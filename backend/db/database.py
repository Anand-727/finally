"""SQLite database manager with lazy schema initialization and seeding."""

from __future__ import annotations

import os
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Iterator

from .seed import DEFAULT_USER_ID, DEFAULT_WATCHLIST, INITIAL_CASH_BALANCE

SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def utc_now_iso() -> str:
    """Return current UTC time as an ISO-8601 string."""
    return datetime.now(UTC).isoformat()


def resolve_db_path(db_path: str | Path | None = None) -> Path | str:
    """Resolve the SQLite database path from argument, env var, or defaults."""
    if db_path is not None:
        return db_path if str(db_path) == ":memory:" else Path(db_path)

    env_path = os.environ.get("DATABASE_PATH", "").strip()
    if env_path:
        return env_path if env_path == ":memory:" else Path(env_path)

    container_db_dir = Path("/app/db")
    if container_db_dir.exists() and container_db_dir.is_dir():
        return container_db_dir / "finally.db"

    repo_root = Path(__file__).resolve().parents[2]
    return repo_root / "db" / "finally.db"


class Database:
    """Thread-safe SQLite wrapper with lazy schema creation and default seeding."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = resolve_db_path(db_path)
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None

    def _open_connection(self) -> sqlite3.Connection:
        if isinstance(self.db_path, Path):
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        else:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA temp_store=MEMORY")
        conn.execute("PRAGMA cache_size=-16000")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def ensure_initialized(self) -> None:
        """Create schema and seed default data if the database is uninitialized."""
        with self._lock:
            if self._conn is None:
                self._conn = self._open_connection()

            row = self._conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='users_profile'"
            ).fetchone()
            if row is None:
                schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
                self._conn.executescript(schema_sql)

            profile = self._conn.execute(
                "SELECT id FROM users_profile WHERE id = ?",
                (DEFAULT_USER_ID,),
            ).fetchone()
            if profile is None:
                now = utc_now_iso()
                with self._conn:
                    self._conn.execute(
                        "INSERT INTO users_profile (id, cash_balance, created_at) VALUES (?, ?, ?)",
                        (DEFAULT_USER_ID, INITIAL_CASH_BALANCE, now),
                    )
                    for ticker in DEFAULT_WATCHLIST:
                        self._conn.execute(
                            "INSERT OR IGNORE INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
                            (str(uuid.uuid4()), DEFAULT_USER_ID, ticker, now),
                        )
                    self._conn.execute(
                        "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) VALUES (?, ?, ?, ?)",
                        (str(uuid.uuid4()), DEFAULT_USER_ID, INITIAL_CASH_BALANCE, now),
                    )

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        """Yield an initialized SQLite connection under lock."""
        with self._lock:
            self.ensure_initialized()
            assert self._conn is not None
            yield self._conn

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """Yield an initialized SQLite connection wrapped in an atomic transaction."""
        with self._lock:
            self.ensure_initialized()
            assert self._conn is not None
            with self._conn:
                yield self._conn

    def close(self) -> None:
        """Close the database connection if open."""
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None
