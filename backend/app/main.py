"""FastAPI application entry point for FinAlly."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
from collections.abc import AsyncGenerator
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.llm import (
    LLMServiceError,
    get_chat_history,
    is_llm_mock_enabled,
    process_chat_message,
    warm_llm_module,
)
from app.market import (
    MarketDataSource,
    PriceCache,
    create_market_data_source,
    create_stream_router,
)
from app.portfolio import (
    PortfolioError,
    TradeValidationError,
    add_to_watchlist,
    compute_portfolio_state,
    execute_trade,
    get_portfolio_history,
    get_tracked_tickers,
    get_watchlist,
    record_portfolio_snapshot,
    remove_from_watchlist,
)
from app.schemas import ChatRequest, TradeRequest, WatchlistRequest, normalize_ticker
from db.database import Database

logger = logging.getLogger(__name__)

# Load .env from project root if present (without overriding explicit env vars)
_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
if _ROOT_ENV.exists():
    load_dotenv(_ROOT_ENV, override=False)
else:
    load_dotenv(override=False)


def resolve_static_dir() -> Path | None:
    """Locate compiled Next.js static export directory if present."""
    env_static = os.environ.get("STATIC_DIR", "").strip()
    candidates = [
        Path(env_static) if env_static else None,
        Path(__file__).resolve().parents[1] / "static",
        Path("/app/static"),
        Path(__file__).resolve().parents[2] / "frontend" / "out",
    ]
    for path in candidates:
        if path and path.exists() and path.is_dir():
            return path
    return None


async def _snapshot_loop(
    db: Database,
    price_cache: PriceCache,
    interval_seconds: float = 30.0,
) -> None:
    """Periodically record portfolio total_value snapshots for the P&L chart."""
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            record_portfolio_snapshot(db, price_cache)
        except Exception:
            logger.exception("Failed to record periodic portfolio snapshot")


def create_app(
    db_path: str | Path | None = None,
    start_market_data: bool = True,
    snapshot_interval: float = 30.0,
) -> FastAPI:
    """Create and configure the FinAlly FastAPI application."""
    database = Database(db_path=db_path)
    price_cache = PriceCache()

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        database.ensure_initialized()
        app.state.db = database
        app.state.price_cache = price_cache

        market_source: MarketDataSource | None = None
        snapshot_task: asyncio.Task | None = None
        warmup_task: asyncio.Task | None = None

        if start_market_data:
            tickers = get_tracked_tickers(database)
            market_source = create_market_data_source(price_cache)
            await market_source.start(tickers)
            snapshot_task = asyncio.create_task(
                _snapshot_loop(database, price_cache, interval_seconds=snapshot_interval),
                name="portfolio-snapshot-loop",
            )
            if not is_llm_mock_enabled():
                warmup_task = asyncio.create_task(
                    asyncio.to_thread(warm_llm_module),
                    name="llm-warmup",
                )

        app.state.market_source = market_source
        try:
            yield
        finally:
            if warmup_task and not warmup_task.done():
                warmup_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await warmup_task
            if snapshot_task and not snapshot_task.done():
                snapshot_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await snapshot_task
            if market_source is not None:
                await market_source.stop()
            database.close()

    app = FastAPI(
        title="FinAlly API",
        description="AI-powered trading workstation backend",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(GZipMiddleware, minimum_size=500)

    @app.middleware("http")
    async def add_cache_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/_next/static/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path.startswith("/api/") and not path.startswith("/api/stream/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.state.db = database
    app.state.price_cache = price_cache
    app.state.market_source = None

    # Include SSE stream router from market data subsystem
    # Note: stream.py uses a module-level router; avoid duplicate route registration across create_app() calls
    stream_router = create_stream_router(price_cache)
    seen_paths: set[tuple[str, tuple[str, ...]]] = set()
    unique_routes = []
    for r in stream_router.routes:
        key = (getattr(r, "path", ""), tuple(sorted(getattr(r, "methods", set()))))
        if key not in seen_paths:
            seen_paths.add(key)
            unique_routes.append(r)
    stream_router.routes = unique_routes
    app.include_router(stream_router)

    @app.get("/api/health")
    async def health() -> dict[str, object]:
        massive_key = os.environ.get("MASSIVE_API_KEY", "").strip()
        return {
            "status": "ok",
            "market_source": "massive" if massive_key else "simulator",
            "llm_mock": is_llm_mock_enabled(),
        }

    @app.get("/api/bootstrap")
    async def bootstrap_endpoint(request: Request) -> dict[str, object]:
        """Single-round-trip initial state payload for fast frontend hydration."""
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        return {
            "watchlist": get_watchlist(db, cache),
            "portfolio": compute_portfolio_state(db, cache),
            "snapshots": get_portfolio_history(db),
            "messages": get_chat_history(db),
        }

    @app.get("/api/portfolio")
    async def get_portfolio_endpoint(request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        return compute_portfolio_state(db, cache)

    @app.post("/api/portfolio/trade")
    async def trade_endpoint(payload: TradeRequest, request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        source: MarketDataSource | None = request.app.state.market_source
        try:
            return await execute_trade(
                db,
                cache,
                ticker=payload.ticker,
                side=payload.side,
                quantity=payload.quantity,
                market_source=source,
            )
        except TradeValidationError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc
        except PortfolioError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

    @app.get("/api/portfolio/history")
    async def portfolio_history_endpoint(request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        return {"snapshots": get_portfolio_history(db)}

    @app.get("/api/watchlist")
    async def watchlist_endpoint(request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        return {"items": get_watchlist(db, cache)}

    @app.post("/api/watchlist", status_code=status.HTTP_201_CREATED)
    async def add_watchlist_endpoint(
        payload: WatchlistRequest,
        request: Request,
    ) -> dict[str, object]:
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        source: MarketDataSource | None = request.app.state.market_source
        item = await add_to_watchlist(db, cache, payload.ticker, market_source=source)
        return item

    @app.delete("/api/watchlist/{ticker}")
    async def delete_watchlist_endpoint(ticker: str, request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        source: MarketDataSource | None = request.app.state.market_source
        try:
            clean = normalize_ticker(ticker)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        removed = await remove_from_watchlist(db, clean, market_source=source)
        if not removed:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"{clean} is not in the watchlist",
            )
        return {"removed": True, "ticker": clean}

    @app.get("/api/chat")
    async def chat_history_endpoint(request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        return {"messages": get_chat_history(db)}

    @app.post("/api/chat")
    async def chat_endpoint(payload: ChatRequest, request: Request) -> dict[str, object]:
        db: Database = request.app.state.db
        cache: PriceCache = request.app.state.price_cache
        source: MarketDataSource | None = request.app.state.market_source
        try:
            return await process_chat_message(
                db,
                cache,
                source,
                user_message=payload.message,
            )
        except LLMServiceError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc

    static_dir = resolve_static_dir()
    if static_dir is not None:
        app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")

        @app.exception_handler(404)
        async def spa_fallback(request: Request, exc: HTTPException) -> FileResponse | JSONResponse:
            if request.url.path.startswith("/api/"):
                return JSONResponse(status_code=404, content={"detail": exc.detail})
            index_file = static_dir / "index.html"
            if index_file.exists():
                return FileResponse(index_file)
            return JSONResponse(status_code=404, content={"detail": "Not found"})

    return app


app = create_app()
