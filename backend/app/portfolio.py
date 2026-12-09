"""Portfolio, trading, and watchlist business logic."""

from __future__ import annotations

import math
import uuid
from typing import Any

from app.market import MarketDataSource, PriceCache
from app.schemas import normalize_ticker
from db.database import Database, utc_now_iso
from db.seed import DEFAULT_USER_ID


class PortfolioError(Exception):
    """Base error for portfolio and watchlist operations."""


class TradeValidationError(PortfolioError):
    """Raised when a trade cannot be executed due to validation rules."""


class WatchlistError(PortfolioError):
    """Raised when a watchlist modification is invalid."""


def compute_portfolio_state(
    db: Database,
    price_cache: PriceCache,
    user_id: str = DEFAULT_USER_ID,
) -> dict[str, Any]:
    """Compute current portfolio summary, positions with live P&L, and recent trades."""
    with db.connection() as conn:
        profile = conn.execute(
            "SELECT cash_balance FROM users_profile WHERE id = ?",
            (user_id,),
        ).fetchone()
        cash_balance = float(profile["cash_balance"]) if profile else 0.0

        pos_rows = conn.execute(
            "SELECT id, ticker, quantity, avg_cost, updated_at FROM positions WHERE user_id = ? ORDER BY ticker ASC",
            (user_id,),
        ).fetchall()

        trade_rows = conn.execute(
            "SELECT id, ticker, side, quantity, price, executed_at FROM trades WHERE user_id = ? ORDER BY executed_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()

    raw_positions: list[dict[str, Any]] = []
    positions_value = 0.0
    total_cost_basis = 0.0

    for row in pos_rows:
        ticker = row["ticker"]
        quantity = float(row["quantity"])
        avg_cost = float(row["avg_cost"])
        cached_price = price_cache.get_price(ticker)
        current_price = cached_price if cached_price is not None else avg_cost

        market_value = round(quantity * current_price, 2)
        cost_basis = quantity * avg_cost
        unrealized_pnl = round(quantity * (current_price - avg_cost), 2)
        unrealized_pnl_percent = (
            round(((current_price - avg_cost) / avg_cost) * 100, 2)
            if avg_cost > 0
            else 0.0
        )

        positions_value += market_value
        total_cost_basis += cost_basis
        raw_positions.append(
            {
                "id": row["id"],
                "ticker": ticker,
                "quantity": round(quantity, 6),
                "avg_cost": round(avg_cost, 4),
                "current_price": round(current_price, 2),
                "market_value": market_value,
                "unrealized_pnl": unrealized_pnl,
                "unrealized_pnl_percent": unrealized_pnl_percent,
                "updated_at": row["updated_at"],
            }
        )

    positions_value = round(positions_value, 2)
    total_value = round(cash_balance + positions_value, 2)
    total_unrealized_pnl = round(positions_value - total_cost_basis, 2)
    total_unrealized_pnl_percent = (
        round((total_unrealized_pnl / total_cost_basis) * 100, 2)
        if total_cost_basis > 0
        else 0.0
    )

    for pos in raw_positions:
        pos["weight"] = (
            round((pos["market_value"] / total_value) * 100, 2) if total_value > 0 else 0.0
        )

    trades = [
        {
            "id": row["id"],
            "ticker": row["ticker"],
            "side": row["side"],
            "quantity": float(row["quantity"]),
            "price": float(row["price"]),
            "executed_at": row["executed_at"],
        }
        for row in trade_rows
    ]

    return {
        "cash_balance": round(cash_balance, 2),
        "positions_value": positions_value,
        "total_value": total_value,
        "total_unrealized_pnl": total_unrealized_pnl,
        "total_unrealized_pnl_percent": total_unrealized_pnl_percent,
        "positions": raw_positions,
        "recent_trades": trades,
    }


def record_portfolio_snapshot(
    db: Database,
    price_cache: PriceCache,
    user_id: str = DEFAULT_USER_ID,
) -> dict[str, Any]:
    """Compute current total portfolio value and insert a snapshot row."""
    state = compute_portfolio_state(db, price_cache, user_id=user_id)
    now = utc_now_iso()
    snap_id = str(uuid.uuid4())
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) VALUES (?, ?, ?, ?)",
            (snap_id, user_id, state["total_value"], now),
        )
    return {
        "id": snap_id,
        "total_value": state["total_value"],
        "recorded_at": now,
    }


def get_portfolio_history(
    db: Database,
    user_id: str = DEFAULT_USER_ID,
    limit: int = 500,
) -> list[dict[str, Any]]:
    """Fetch portfolio value snapshots ordered chronologically."""
    with db.connection() as conn:
        rows = conn.execute(
            """
            SELECT id, total_value, recorded_at
            FROM (
                SELECT rowid AS _rowid, id, total_value, recorded_at
                FROM portfolio_snapshots
                WHERE user_id = ?
                ORDER BY recorded_at DESC, rowid DESC
                LIMIT ?
            )
            ORDER BY recorded_at ASC, _rowid ASC
            """,
            (user_id, limit),
        ).fetchall()

    return [
        {
            "id": row["id"],
            "total_value": float(row["total_value"]),
            "recorded_at": row["recorded_at"],
        }
        for row in rows
    ]


async def execute_trade(
    db: Database,
    price_cache: PriceCache,
    ticker: str,
    side: str,
    quantity: float,
    market_source: MarketDataSource | None = None,
    user_id: str = DEFAULT_USER_ID,
) -> dict[str, Any]:
    """Validate and execute a market order trade at the current cached price."""
    clean_ticker = normalize_ticker(ticker)
    if side not in ("buy", "sell"):
        raise TradeValidationError(f"Invalid trade side: {side}")
    if not math.isfinite(quantity) or quantity <= 0:
        raise TradeValidationError("Trade quantity must be a positive finite number")

    price = price_cache.get_price(clean_ticker)
    if price is None and market_source is not None and side == "buy":
        await market_source.add_ticker(clean_ticker)
        price = price_cache.get_price(clean_ticker)

    if price is None or price <= 0:
        raise TradeValidationError(
            f"No live market price available for {clean_ticker}. Add it to the watchlist first."
        )

    now = utc_now_iso()
    trade_id = str(uuid.uuid4())

    with db.transaction() as conn:
        profile = conn.execute(
            "SELECT cash_balance FROM users_profile WHERE id = ?",
            (user_id,),
        ).fetchone()
        if profile is None:
            raise TradeValidationError("User profile not initialized")

        cash_balance = float(profile["cash_balance"])
        pos = conn.execute(
            "SELECT id, quantity, avg_cost FROM positions WHERE user_id = ? AND ticker = ?",
            (user_id, clean_ticker),
        ).fetchone()

        if side == "buy":
            total_cost = quantity * price
            if cash_balance + 1e-6 < total_cost:
                raise TradeValidationError(
                    f"Insufficient cash: need ${total_cost:,.2f} to buy {quantity:g} {clean_ticker}, "
                    f"available ${cash_balance:,.2f}"
                )
            new_cash = round(max(0.0, cash_balance - total_cost), 4)
            if pos is None:
                conn.execute(
                    """
                    INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (str(uuid.uuid4()), user_id, clean_ticker, round(quantity, 6), round(price, 4), now),
                )
            else:
                old_qty = float(pos["quantity"])
                old_avg = float(pos["avg_cost"])
                new_qty = round(old_qty + quantity, 6)
                new_avg = round(((old_qty * old_avg) + (quantity * price)) / new_qty, 4)
                conn.execute(
                    "UPDATE positions SET quantity = ?, avg_cost = ?, updated_at = ? WHERE id = ?",
                    (new_qty, new_avg, now, pos["id"]),
                )
        else:
            if pos is None:
                raise TradeValidationError(f"Insufficient shares: you do not hold any {clean_ticker}")
            old_qty = float(pos["quantity"])
            if old_qty + 1e-9 < quantity:
                raise TradeValidationError(
                    f"Insufficient shares: trying to sell {quantity:g} {clean_ticker}, "
                    f"only hold {old_qty:g}"
                )
            proceeds = quantity * price
            new_cash = round(cash_balance + proceeds, 4)
            remaining = round(old_qty - quantity, 6)
            if remaining <= 1e-9:
                conn.execute("DELETE FROM positions WHERE id = ?", (pos["id"],))
            else:
                conn.execute(
                    "UPDATE positions SET quantity = ?, updated_at = ? WHERE id = ?",
                    (remaining, now, pos["id"]),
                )

        conn.execute(
            "UPDATE users_profile SET cash_balance = ? WHERE id = ?",
            (new_cash, user_id),
        )
        conn.execute(
            """
            INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (trade_id, user_id, clean_ticker, side, round(quantity, 6), round(price, 2), now),
        )

    snapshot = record_portfolio_snapshot(db, price_cache, user_id=user_id)
    portfolio = compute_portfolio_state(db, price_cache, user_id=user_id)

    return {
        "trade": {
            "id": trade_id,
            "ticker": clean_ticker,
            "side": side,
            "quantity": round(quantity, 6),
            "price": round(price, 2),
            "total": round(quantity * price, 2),
            "executed_at": now,
        },
        "portfolio": portfolio,
        "snapshot": snapshot,
    }


def get_watchlist(
    db: Database,
    price_cache: PriceCache,
    user_id: str = DEFAULT_USER_ID,
) -> list[dict[str, Any]]:
    """Return all watched tickers joined with their latest PriceCache snapshot."""
    with db.connection() as conn:
        rows = conn.execute(
            "SELECT id, ticker, added_at FROM watchlist WHERE user_id = ? ORDER BY added_at ASC, ticker ASC",
            (user_id,),
        ).fetchall()

    items: list[dict[str, Any]] = []
    for row in rows:
        ticker = row["ticker"]
        update = price_cache.get(ticker)
        items.append(
            {
                "id": row["id"],
                "ticker": ticker,
                "added_at": row["added_at"],
                "price": update.price if update else None,
                "previous_price": update.previous_price if update else None,
                "change": update.change if update else 0.0,
                "change_percent": update.change_percent if update else 0.0,
                "direction": update.direction if update else "flat",
                "timestamp": update.timestamp if update else None,
            }
        )
    return items


def get_tracked_tickers(db: Database, user_id: str = DEFAULT_USER_ID) -> list[str]:
    """Return the union of watchlist tickers and held position tickers."""
    with db.connection() as conn:
        watch_rows = conn.execute(
            "SELECT ticker FROM watchlist WHERE user_id = ?",
            (user_id,),
        ).fetchall()
        pos_rows = conn.execute(
            "SELECT ticker FROM positions WHERE user_id = ?",
            (user_id,),
        ).fetchall()

    seen: set[str] = set()
    ordered: list[str] = []
    for row in [*watch_rows, *pos_rows]:
        t = row["ticker"]
        if t not in seen:
            seen.add(t)
            ordered.append(t)
    return ordered


async def add_to_watchlist(
    db: Database,
    price_cache: PriceCache,
    ticker: str,
    market_source: MarketDataSource | None = None,
    user_id: str = DEFAULT_USER_ID,
) -> dict[str, Any]:
    """Add a ticker to the watchlist and start streaming it."""
    clean_ticker = normalize_ticker(ticker)
    now = utc_now_iso()
    item_id = str(uuid.uuid4())

    with db.transaction() as conn:
        existing = conn.execute(
            "SELECT id, ticker, added_at FROM watchlist WHERE user_id = ? AND ticker = ?",
            (user_id, clean_ticker),
        ).fetchone()
        if existing is None:
            conn.execute(
                "INSERT INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
                (item_id, user_id, clean_ticker, now),
            )
            added = True
        else:
            item_id = existing["id"]
            now = existing["added_at"]
            added = False

    if market_source is not None:
        await market_source.add_ticker(clean_ticker)

    update = price_cache.get(clean_ticker)
    return {
        "id": item_id,
        "ticker": clean_ticker,
        "added_at": now,
        "already_existed": not added,
        "price": update.price if update else None,
        "previous_price": update.previous_price if update else None,
        "change": update.change if update else 0.0,
        "change_percent": update.change_percent if update else 0.0,
        "direction": update.direction if update else "flat",
        "timestamp": update.timestamp if update else None,
    }


async def remove_from_watchlist(
    db: Database,
    ticker: str,
    market_source: MarketDataSource | None = None,
    user_id: str = DEFAULT_USER_ID,
) -> bool:
    """Remove a ticker from the watchlist. Returns True if it existed."""
    clean_ticker = normalize_ticker(ticker)
    with db.transaction() as conn:
        cursor = conn.execute(
            "DELETE FROM watchlist WHERE user_id = ? AND ticker = ?",
            (user_id, clean_ticker),
        )
        removed = cursor.rowcount > 0
        held = conn.execute(
            "SELECT 1 FROM positions WHERE user_id = ? AND ticker = ?",
            (user_id, clean_ticker),
        ).fetchone()

    if removed and held is None and market_source is not None:
        await market_source.remove_ticker(clean_ticker)

    return removed
