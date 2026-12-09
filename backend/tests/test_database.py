"""Tests for SQLite database initialization and seeding."""

from __future__ import annotations

from db.database import Database
from db.seed import DEFAULT_USER_ID, DEFAULT_WATCHLIST, INITIAL_CASH_BALANCE


class TestDatabaseInitialization:
    """Tests for lazy database schema creation and seeding."""

    def test_lazy_init_creates_schema_and_seeds_defaults(self, tmp_path):
        db_file = tmp_path / "finally.db"
        db = Database(db_path=db_file)
        try:
            with db.connection() as conn:
                profile = conn.execute(
                    "SELECT id, cash_balance FROM users_profile WHERE id = ?",
                    (DEFAULT_USER_ID,),
                ).fetchone()
                watchlist = conn.execute(
                    "SELECT ticker FROM watchlist WHERE user_id = ?",
                    (DEFAULT_USER_ID,),
                ).fetchall()
                snapshots = conn.execute(
                    "SELECT total_value FROM portfolio_snapshots WHERE user_id = ?",
                    (DEFAULT_USER_ID,),
                ).fetchall()

            assert db_file.exists()
            assert profile is not None
            assert profile["cash_balance"] == INITIAL_CASH_BALANCE
            assert {row["ticker"] for row in watchlist} == set(DEFAULT_WATCHLIST)
            assert len(snapshots) == 1
            assert snapshots[0]["total_value"] == INITIAL_CASH_BALANCE
        finally:
            db.close()

    def test_reinit_does_not_overwrite_existing_user_state(self, tmp_path):
        db_file = tmp_path / "finally.db"
        db = Database(db_path=db_file)
        try:
            with db.transaction() as conn:
                conn.execute(
                    "UPDATE users_profile SET cash_balance = 4200.0 WHERE id = ?",
                    (DEFAULT_USER_ID,),
                )
                conn.execute(
                    "DELETE FROM watchlist WHERE user_id = ? AND ticker = 'NFLX'",
                    (DEFAULT_USER_ID,),
                )

            # Re-initializing on existing DB should preserve user modifications
            db.ensure_initialized()

            with db.connection() as conn:
                profile = conn.execute(
                    "SELECT cash_balance FROM users_profile WHERE id = ?",
                    (DEFAULT_USER_ID,),
                ).fetchone()
                tickers = {
                    r["ticker"]
                    for r in conn.execute(
                        "SELECT ticker FROM watchlist WHERE user_id = ?",
                        (DEFAULT_USER_ID,),
                    ).fetchall()
                }

            assert profile["cash_balance"] == 4200.0
            assert "NFLX" not in tickers
        finally:
            db.close()
