"""AI chat integration via LiteLLM/OpenRouter (Cerebras) with structured outputs."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import uuid
from typing import Any

from pydantic import ValidationError

from app.market import MarketDataSource, PriceCache
from app.portfolio import (
    PortfolioError,
    add_to_watchlist,
    compute_portfolio_state,
    execute_trade,
    get_portfolio_history,
    get_watchlist,
    remove_from_watchlist,
)
from app.schemas import ChatLLMResponse, TradeAction, WatchlistAction, normalize_ticker
from db.database import Database, utc_now_iso
from db.seed import DEFAULT_USER_ID

logger = logging.getLogger(__name__)

# Lazily imported on first real LLM call so startup and mock mode stay fast.
completion: Any = None


def warm_llm_module() -> None:
    """Pre-import LiteLLM in a background thread so first chat response is fast."""
    global completion
    if completion is None and not is_llm_mock_enabled():
        os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
        from litellm import completion as litellm_completion

        completion = litellm_completion

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}


class LLMServiceError(Exception):
    """Raised when the upstream LLM provider fails."""


def is_llm_mock_enabled() -> bool:
    """Return True when LLM_MOCK environment variable is truthy."""
    return os.environ.get("LLM_MOCK", "false").strip().lower() in {"1", "true", "yes", "on"}


def parse_llm_response(raw_content: str) -> ChatLLMResponse:
    """Parse structured JSON output from the LLM, tolerating code fences or plain text."""
    text = (raw_content or "").strip()
    if not text:
        return ChatLLMResponse(
            message="I received an empty response. Please try asking again.",
            trades=[],
            watchlist_changes=[],
        )

    candidates = [text]
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    if fenced:
        candidates.insert(0, fenced.group(1))
    else:
        brace_match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if brace_match and brace_match.group(0) != text:
            candidates.append(brace_match.group(0))

    for candidate in candidates:
        try:
            return ChatLLMResponse.model_validate_json(candidate)
        except ValidationError:
            continue

    logger.warning("Failed to parse structured LLM output; falling back to plain message")
    return ChatLLMResponse(message=text, trades=[], watchlist_changes=[])


def build_system_prompt(portfolio: dict[str, Any], watchlist: list[dict[str, Any]]) -> str:
    """Construct the FinAlly system prompt with live portfolio and watchlist context."""
    positions_lines = []
    for p in portfolio["positions"]:
        positions_lines.append(
            f"  - {p['ticker']}: {p['quantity']:g} shares @ avg ${p['avg_cost']:.2f}, "
            f"current ${p['current_price']:.2f}, value ${p['market_value']:,.2f}, "
            f"P&L ${p['unrealized_pnl']:+,.2f} ({p['unrealized_pnl_percent']:+.2f}%), "
            f"weight {p['weight']:.1f}%"
        )
    positions_text = "\n".join(positions_lines) if positions_lines else "  (No open positions)"

    watchlist_lines = []
    for w in watchlist:
        price_str = f"${w['price']:.2f}" if w["price"] is not None else "N/A"
        watchlist_lines.append(
            f"  - {w['ticker']}: {price_str} ({w['change_percent']:+.2f}%)"
        )
    watchlist_text = "\n".join(watchlist_lines) if watchlist_lines else "  (Watchlist empty)"

    return (
        "You are FinAlly, an AI trading assistant integrated into a simulated trading terminal.\n"
        "Instructions:\n"
        "- Analyze portfolio composition, risk concentration, and P&L concisely and data-driven.\n"
        "- Suggest trades with clear reasoning.\n"
        "- Execute market orders immediately via the `trades` array when the user asks or agrees.\n"
        "- Manage the watchlist proactively via `watchlist_changes` when appropriate.\n"
        "- Always respond with valid JSON matching the structured schema (`message`, `trades`, `watchlist_changes`).\n"
        "- Never invent tickers or quantities the user did not ask for unless recommending and clearly explaining.\n\n"
        f"CURRENT PORTFOLIO STATE:\n"
        f"- Cash Balance: ${portfolio['cash_balance']:,.2f}\n"
        f"- Positions Value: ${portfolio['positions_value']:,.2f}\n"
        f"- Total Portfolio Value: ${portfolio['total_value']:,.2f}\n"
        f"- Total Unrealized P&L: ${portfolio['total_unrealized_pnl']:+,.2f} "
        f"({portfolio['total_unrealized_pnl_percent']:+.2f}%)\n"
        f"- Positions:\n{positions_text}\n\n"
        f"CURRENT WATCHLIST:\n{watchlist_text}"
    )


def generate_mock_response(
    user_message: str,
    portfolio: dict[str, Any],
    watchlist: list[dict[str, Any]],
) -> ChatLLMResponse:
    """Generate deterministic structured responses when LLM_MOCK=true."""
    trades: list[TradeAction] = []
    watchlist_changes: list[WatchlistAction] = []

    trade_match = re.search(
        r"\b(buy|sell)\s+(\d+(?:\.\d+)?)\s*(?:shares?\s+(?:of\s+)?)?([a-zA-Z][a-zA-Z0-9.\-]{0,9})\b",
        user_message,
        flags=re.IGNORECASE,
    )
    if trade_match:
        side = trade_match.group(1).lower()
        qty = float(trade_match.group(2))
        ticker = trade_match.group(3).upper()
        trades.append(TradeAction(ticker=ticker, side=side, quantity=qty))  # type: ignore[arg-type]

    watch_add = re.search(
        r"\b(?:add|watch)\s+([a-zA-Z][a-zA-Z0-9.\-]{0,9})(?:\s+to\s+(?:my\s+)?watchlist)?\b",
        user_message,
        flags=re.IGNORECASE,
    )
    if watch_add and not trade_match:
        ticker = watch_add.group(1).upper()
        if ticker not in {"TO", "THE", "MY", "A", "STOCK"}:
            watchlist_changes.append(WatchlistAction(ticker=ticker, action="add"))

    watch_remove = re.search(
        r"\b(?:remove|unwatch|delete)\s+([a-zA-Z][a-zA-Z0-9.\-]{0,9})(?:\s+from\s+(?:my\s+)?watchlist)?\b",
        user_message,
        flags=re.IGNORECASE,
    )
    if watch_remove and not trade_match:
        ticker = watch_remove.group(1).upper()
        if ticker not in {"FROM", "THE", "MY", "A", "STOCK"}:
            watchlist_changes.append(WatchlistAction(ticker=ticker, action="remove"))

    if trades:
        t = trades[0]
        msg = f"[Mock FinAlly] Submitting {t.side.upper()} order for {t.quantity:g} shares of {t.ticker}."
    elif watchlist_changes:
        w = watchlist_changes[0]
        verb = "Adding" if w.action == "add" else "Removing"
        msg = f"[Mock FinAlly] {verb} {w.ticker} {'to' if w.action == 'add' else 'from'} your watchlist."
    else:
        pos_count = len(portfolio["positions"])
        watch_tickers = ", ".join(w["ticker"] for w in watchlist[:5])
        msg = (
            f"[Mock FinAlly] Portfolio total is ${portfolio['total_value']:,.2f} "
            f"(${portfolio['cash_balance']:,.2f} cash, {pos_count} open position(s)). "
            f"Tracking {len(watchlist)} watchlist tickers including {watch_tickers}. "
            "Ask me to buy/sell shares or manage your watchlist anytime."
        )

    return ChatLLMResponse(
        message=msg,
        trades=trades,
        watchlist_changes=watchlist_changes,
    )


def _call_cerebras_sync(messages: list[dict[str, str]]) -> ChatLLMResponse:
    """Invoke LiteLLM via OpenRouter with Cerebras provider and structured output."""
    global completion
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key or api_key == "your-openrouter-api-key-here":
        raise LLMServiceError(
            "OPENROUTER_API_KEY is not configured. Set it in .env or enable LLM_MOCK=true."
        )

    if completion is None:
        os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
        from litellm import completion as litellm_completion

        completion = litellm_completion

    try:
        response = completion(
            model=MODEL,
            messages=messages,
            response_format=ChatLLMResponse,
            reasoning_effort="low",
            extra_body=EXTRA_BODY,
        )
    except Exception as exc:
        logger.exception("LiteLLM completion call failed")
        raise LLMServiceError(f"AI service error: {exc}") from exc

    raw_content = response.choices[0].message.content or ""
    return parse_llm_response(raw_content)


def get_chat_history(
    db: Database,
    user_id: str = DEFAULT_USER_ID,
    limit: int = 100,
) -> list[dict[str, Any]]:
    """Return chat messages ordered chronologically."""
    with db.connection() as conn:
        rows = conn.execute(
            """
            SELECT id, role, content, actions, created_at
            FROM (
                SELECT rowid AS _rowid, id, role, content, actions, created_at
                FROM chat_messages
                WHERE user_id = ?
                ORDER BY created_at DESC, rowid DESC
                LIMIT ?
            )
            ORDER BY created_at ASC, _rowid ASC
            """,
            (user_id, limit),
        ).fetchall()

    messages: list[dict[str, Any]] = []
    for row in rows:
        actions = json.loads(row["actions"]) if row["actions"] else None
        messages.append(
            {
                "id": row["id"],
                "role": row["role"],
                "content": row["content"],
                "actions": actions,
                "created_at": row["created_at"],
            }
        )
    return messages


async def process_chat_message(
    db: Database,
    price_cache: PriceCache,
    market_source: MarketDataSource | None,
    user_message: str,
    user_id: str = DEFAULT_USER_ID,
) -> dict[str, Any]:
    """Process a user chat message, invoke LLM, auto-execute actions, and persist history."""
    portfolio = compute_portfolio_state(db, price_cache, user_id=user_id)
    watchlist = get_watchlist(db, price_cache, user_id=user_id)
    history = get_chat_history(db, user_id=user_id, limit=20)

    if is_llm_mock_enabled():
        llm_result = generate_mock_response(user_message, portfolio, watchlist)
    else:
        system_prompt = build_system_prompt(portfolio, watchlist)
        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for item in history:
            messages.append({"role": item["role"], "content": item["content"]})
        messages.append({"role": "user", "content": user_message})
        llm_result = await asyncio.to_thread(_call_cerebras_sync, messages)

    user_msg_id = str(uuid.uuid4())
    user_ts = utc_now_iso()
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO chat_messages (id, user_id, role, content, actions, created_at)
            VALUES (?, ?, 'user', ?, NULL, ?)
            """,
            (user_msg_id, user_id, user_message, user_ts),
        )

    executed_watchlist: list[dict[str, Any]] = []
    for change in llm_result.watchlist_changes:
        try:
            ticker = normalize_ticker(change.ticker)
            if change.action == "add":
                item = await add_to_watchlist(
                    db, price_cache, ticker, market_source=market_source, user_id=user_id
                )
                executed_watchlist.append(
                    {
                        "ticker": ticker,
                        "action": "add",
                        "status": "skipped" if item["already_existed"] else "executed",
                    }
                )
            else:
                removed = await remove_from_watchlist(
                    db, ticker, market_source=market_source, user_id=user_id
                )
                executed_watchlist.append(
                    {
                        "ticker": ticker,
                        "action": "remove",
                        "status": "executed" if removed else "skipped",
                    }
                )
        except Exception as exc:
            executed_watchlist.append(
                {
                    "ticker": change.ticker,
                    "action": change.action,
                    "status": "error",
                    "error": str(exc),
                }
            )

    executed_trades: list[dict[str, Any]] = []
    trade_errors: list[str] = []
    for trade in llm_result.trades:
        try:
            result = await execute_trade(
                db,
                price_cache,
                ticker=trade.ticker,
                side=trade.side,
                quantity=trade.quantity,
                market_source=market_source,
                user_id=user_id,
            )
            executed_trades.append(
                {
                    **result["trade"],
                    "status": "executed",
                }
            )
        except (PortfolioError, ValueError) as exc:
            err = str(exc)
            trade_errors.append(err)
            executed_trades.append(
                {
                    "ticker": trade.ticker.upper(),
                    "side": trade.side,
                    "quantity": trade.quantity,
                    "status": "error",
                    "error": err,
                }
            )

    final_message = llm_result.message
    if trade_errors:
        errors_summary = "; ".join(trade_errors)
        final_message = f"{final_message}\n\nNote — Trade validation issue: {errors_summary}"

    actions_payload = {
        "trades": executed_trades,
        "watchlist_changes": executed_watchlist,
    }

    assistant_msg_id = str(uuid.uuid4())
    assistant_ts = utc_now_iso()
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO chat_messages (id, user_id, role, content, actions, created_at)
            VALUES (?, ?, 'assistant', ?, ?, ?)
            """,
            (assistant_msg_id, user_id, final_message, json.dumps(actions_payload), assistant_ts),
        )

    updated_portfolio = compute_portfolio_state(db, price_cache, user_id=user_id)
    updated_watchlist = get_watchlist(db, price_cache, user_id=user_id)
    updated_snapshots = get_portfolio_history(db, user_id=user_id)

    return {
        "id": assistant_msg_id,
        "role": "assistant",
        "content": final_message,
        "actions": actions_payload,
        "created_at": assistant_ts,
        "portfolio": updated_portfolio,
        "watchlist": updated_watchlist,
        "snapshots": updated_snapshots,
    }
