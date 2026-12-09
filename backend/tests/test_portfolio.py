"""Tests for portfolio trading logic, P&L calculation, and watchlist management."""

from __future__ import annotations

import pytest

from app.market.cache import PriceCache
from app.market.simulator import SimulatorDataSource
from app.portfolio import (
    TradeValidationError,
    add_to_watchlist,
    compute_portfolio_state,
    execute_trade,
    get_portfolio_history,
    remove_from_watchlist,
)
from db.database import Database


@pytest.mark.asyncio
class TestPortfolioTrading:
    """Unit tests for trade execution and portfolio math."""

    async def test_buy_and_weighted_average_cost(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("AAPL", 100.0)

        try:
            res1 = await execute_trade(db, cache, "aapl", "buy", 10)
            assert res1["trade"]["ticker"] == "AAPL"
            assert res1["portfolio"]["cash_balance"] == 9000.0
            assert len(res1["portfolio"]["positions"]) == 1
            assert res1["portfolio"]["positions"][0]["avg_cost"] == 100.0

            # Price rises to $120; buy 10 more -> weighted avg = $110
            cache.update("AAPL", 120.0)
            res2 = await execute_trade(db, cache, "AAPL", "buy", 10)
            pos = res2["portfolio"]["positions"][0]
            assert res2["portfolio"]["cash_balance"] == 7800.0
            assert pos["quantity"] == 20.0
            assert pos["avg_cost"] == 110.0
            assert pos["current_price"] == 120.0
            assert pos["unrealized_pnl"] == 200.0
            assert res2["portfolio"]["total_value"] == 10200.0

            # Initial snapshot + 2 trade snapshots
            history = get_portfolio_history(db)
            assert len(history) == 3
        finally:
            db.close()

    async def test_sell_partial_and_full_at_loss(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("TSLA", 200.0)

        try:
            await execute_trade(db, cache, "TSLA", "buy", 10)
            cache.update("TSLA", 150.0)

            res = await execute_trade(db, cache, "TSLA", "sell", 4)
            pos = res["portfolio"]["positions"][0]
            assert pos["quantity"] == 6.0
            assert pos["avg_cost"] == 200.0
            assert pos["unrealized_pnl"] == -300.0
            assert pos["unrealized_pnl_percent"] == -25.0
            assert res["portfolio"]["cash_balance"] == 8600.0

            # Sell remaining 6 shares -> position disappears
            res2 = await execute_trade(db, cache, "TSLA", "sell", 6)
            assert res2["portfolio"]["positions"] == []
            assert res2["portfolio"]["cash_balance"] == 9500.0
        finally:
            db.close()

    async def test_buy_insufficient_cash_fails(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("NVDA", 800.0)

        try:
            with pytest.raises(TradeValidationError, match="Insufficient cash"):
                await execute_trade(db, cache, "NVDA", "buy", 20)
            state = compute_portfolio_state(db, cache)
            assert state["cash_balance"] == 10000.0
            assert state["positions"] == []
        finally:
            db.close()

    async def test_sell_more_than_owned_or_unheld_fails(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("MSFT", 400.0)

        try:
            with pytest.raises(TradeValidationError, match="do not hold"):
                await execute_trade(db, cache, "MSFT", "sell", 1)

            await execute_trade(db, cache, "MSFT", "buy", 2)
            with pytest.raises(TradeValidationError, match="Insufficient shares"):
                await execute_trade(db, cache, "MSFT", "sell", 5)
        finally:
            db.close()

    async def test_watchlist_crud_preserves_held_position_stream(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        source = SimulatorDataSource(cache, update_interval=10.0)
        await source.start(["AAPL"])

        try:
            added = await add_to_watchlist(db, cache, "pypl", market_source=source)
            assert added["ticker"] == "PYPL"
            assert added["already_existed"] is False
            assert "PYPL" in source.get_tickers()

            dup = await add_to_watchlist(db, cache, "PYPL", market_source=source)
            assert dup["already_existed"] is True

            # Buy AAPL, then remove AAPL from watchlist -> simulator should still track AAPL
            await execute_trade(db, cache, "AAPL", "buy", 1, market_source=source)
            removed = await remove_from_watchlist(db, "AAPL", market_source=source)
            assert removed is True
            assert "AAPL" in source.get_tickers()

            # Remove PYPL (not held) -> simulator stops tracking PYPL
            removed_pypl = await remove_from_watchlist(db, "PYPL", market_source=source)
            assert removed_pypl is True
            assert "PYPL" not in source.get_tickers()
        finally:
            await source.stop()
            db.close()
