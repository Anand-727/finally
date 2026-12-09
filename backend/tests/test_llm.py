"""Tests for LLM structured output parsing, mock mode, and chat trade execution."""

from __future__ import annotations

import json
import os
from unittest.mock import MagicMock, patch

import pytest

from app.llm import (
    generate_mock_response,
    get_chat_history,
    parse_llm_response,
    process_chat_message,
)
from app.market.cache import PriceCache
from app.market.simulator import SimulatorDataSource
from app.portfolio import compute_portfolio_state, get_watchlist
from db.database import Database


class TestLLMResponseParsing:
    """Unit tests for parsing structured LLM outputs."""

    def test_valid_json_parsed(self):
        raw = json.dumps(
            {
                "message": "Buying 2 AAPL now.",
                "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 2}],
                "watchlist_changes": [{"ticker": "PYPL", "action": "add"}],
            }
        )
        parsed = parse_llm_response(raw)
        assert parsed.message == "Buying 2 AAPL now."
        assert len(parsed.trades) == 1
        assert parsed.trades[0].ticker == "AAPL"
        assert len(parsed.watchlist_changes) == 1

    def test_fenced_json_parsed(self):
        raw = '```json\n{"message": "Hello", "trades": [], "watchlist_changes": []}\n```'
        parsed = parse_llm_response(raw)
        assert parsed.message == "Hello"
        assert parsed.trades == []

    def test_malformed_response_falls_back_gracefully(self):
        raw = "Sorry, I had trouble formatting JSON, your portfolio looks balanced."
        parsed = parse_llm_response(raw)
        assert parsed.message == raw
        assert parsed.trades == []
        assert parsed.watchlist_changes == []

    def test_empty_response_falls_back_gracefully(self):
        parsed = parse_llm_response("")
        assert "empty response" in parsed.message.lower()
        assert parsed.trades == []


@pytest.mark.asyncio
class TestChatProcessing:
    """Integration tests for chat processing and auto-executed actions."""

    async def test_mock_mode_executes_trade_and_persists_history(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        source = SimulatorDataSource(cache, update_interval=10.0)
        await source.start(["AAPL", "MSFT"])

        try:
            with patch.dict(os.environ, {"LLM_MOCK": "true"}):
                result = await process_chat_message(
                    db, cache, source, "Please buy 2 shares of AAPL"
                )

            assert result["role"] == "assistant"
            assert len(result["actions"]["trades"]) == 1
            assert result["actions"]["trades"][0]["status"] == "executed"
            assert result["actions"]["trades"][0]["ticker"] == "AAPL"
            assert result["portfolio"]["positions"][0]["quantity"] == 2.0

            history = get_chat_history(db)
            assert len(history) == 2
            assert history[0]["role"] == "user"
            assert history[1]["role"] == "assistant"
        finally:
            await source.stop()
            db.close()

    async def test_llm_completion_failed_trade_reports_validation_note(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("NVDA", 800.0)

        mock_choice = MagicMock()
        mock_choice.message.content = json.dumps(
            {
                "message": "Attempting to buy 100 NVDA.",
                "trades": [{"ticker": "NVDA", "side": "buy", "quantity": 100}],
                "watchlist_changes": [{"ticker": "AMD", "action": "add"}],
            }
        )
        mock_resp = MagicMock()
        mock_resp.choices = [mock_choice]

        try:
            with (
                patch.dict(os.environ, {"LLM_MOCK": "false", "OPENROUTER_API_KEY": "sk-test"}),
                patch("app.llm.completion", return_value=mock_resp),
            ):
                result = await process_chat_message(db, cache, None, "Buy 100 NVDA and watch AMD")

            assert result["actions"]["watchlist_changes"][0]["status"] == "executed"
            assert result["actions"]["trades"][0]["status"] == "error"
            assert "Insufficient cash" in result["content"]
            assert result["portfolio"]["cash_balance"] == 10000.0
        finally:
            db.close()

    async def test_mock_analysis_response(self, tmp_path):
        db = Database(db_path=tmp_path / "test.db")
        cache = PriceCache()
        cache.update("AAPL", 190.0)
        try:
            portfolio = compute_portfolio_state(db, cache)
            watchlist = get_watchlist(db, cache)
            resp = generate_mock_response("How is my portfolio doing?", portfolio, watchlist)
            assert "$10,000.00" in resp.message
            assert resp.trades == []
        finally:
            db.close()
