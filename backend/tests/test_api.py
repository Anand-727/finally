"""API endpoint tests for FinAlly FastAPI app."""

from __future__ import annotations

import os
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import create_app


class TestFinAllyAPI:
    """End-to-end FastAPI route tests using TestClient."""

    def test_health_and_initial_state(self, tmp_path):
        app = create_app(db_path=tmp_path / "api.db", start_market_data=True)
        with patch.dict(os.environ, {"LLM_MOCK": "true", "MASSIVE_API_KEY": ""}):
            with TestClient(app) as client:
                health = client.get("/api/health")
                assert health.status_code == 200
                assert health.json() == {
                    "status": "ok",
                    "market_source": "simulator",
                    "llm_mock": True,
                }

                portfolio = client.get("/api/portfolio")
                assert portfolio.status_code == 200
                pdata = portfolio.json()
                assert pdata["cash_balance"] == 10000.0
                assert pdata["total_value"] == 10000.0
                assert pdata["positions"] == []

                watchlist = client.get("/api/watchlist")
                assert watchlist.status_code == 200
                items = watchlist.json()["items"]
                assert len(items) == 10
                assert all(item["price"] is not None for item in items)

                history = client.get("/api/portfolio/history")
                assert history.status_code == 200
                assert len(history.json()["snapshots"]) >= 1

                bootstrap = client.get("/api/bootstrap")
                assert bootstrap.status_code == 200
                bdata = bootstrap.json()
                assert len(bdata["watchlist"]) == 10
                assert bdata["portfolio"]["total_value"] == 10000.0
                assert len(bdata["snapshots"]) >= 1
                assert bdata["messages"] == []

    def test_trade_and_watchlist_routes(self, tmp_path):
        app = create_app(db_path=tmp_path / "api_trade.db", start_market_data=True)
        with TestClient(app) as client:
            # Buy 2 AAPL
            buy_resp = client.post(
                "/api/portfolio/trade",
                json={"ticker": "AAPL", "quantity": 2, "side": "buy"},
            )
            assert buy_resp.status_code == 200
            body = buy_resp.json()
            assert body["trade"]["ticker"] == "AAPL"
            assert body["trade"]["side"] == "buy"
            assert len(body["portfolio"]["positions"]) == 1
            assert body["portfolio"]["cash_balance"] < 10000.0

            # Sell too many -> 400
            bad_sell = client.post(
                "/api/portfolio/trade",
                json={"ticker": "AAPL", "quantity": 50, "side": "sell"},
            )
            assert bad_sell.status_code == 400

            # Invalid negative quantity -> 422
            bad_qty = client.post(
                "/api/portfolio/trade",
                json={"ticker": "AAPL", "quantity": -1, "side": "buy"},
            )
            assert bad_qty.status_code == 422

            # Add ticker to watchlist
            add_watch = client.post("/api/watchlist", json={"ticker": "PYPL"})
            assert add_watch.status_code == 201
            assert add_watch.json()["ticker"] == "PYPL"
            assert add_watch.json()["price"] is not None

            # Delete ticker from watchlist
            del_watch = client.delete("/api/watchlist/PYPL")
            assert del_watch.status_code == 200
            assert del_watch.json()["removed"] is True

            # Deleting non-existent ticker -> 404
            del_missing = client.delete("/api/watchlist/PYPL")
            assert del_missing.status_code == 404

    def test_chat_route_mock_mode(self, tmp_path):
        app = create_app(db_path=tmp_path / "api_chat.db", start_market_data=True)
        with patch.dict(os.environ, {"LLM_MOCK": "true"}):
            with TestClient(app) as client:
                chat_resp = client.post(
                    "/api/chat",
                    json={"message": "Buy 1 MSFT"},
                )
                assert chat_resp.status_code == 200
                data = chat_resp.json()
                assert data["role"] == "assistant"
                assert data["actions"]["trades"][0]["ticker"] == "MSFT"
                assert data["actions"]["trades"][0]["status"] == "executed"
                assert len(data["portfolio"]["positions"]) == 1

                hist = client.get("/api/chat")
                assert hist.status_code == 200
                assert len(hist.json()["messages"]) == 2

    def test_static_frontend_serving(self, tmp_path):
        static_dir = tmp_path / "static"
        static_dir.mkdir()
        (static_dir / "index.html").write_text("<html><body>FinAlly UI</body></html>", encoding="utf-8")

        with patch.dict(os.environ, {"STATIC_DIR": str(static_dir)}):
            app = create_app(db_path=tmp_path / "api_static.db", start_market_data=False)
            with TestClient(app) as client:
                home = client.get("/")
                assert home.status_code == 200
                assert "FinAlly UI" in home.text

                health = client.get("/api/health")
                assert health.status_code == 200
                assert health.json()["status"] == "ok"
