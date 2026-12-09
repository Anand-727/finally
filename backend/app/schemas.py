"""Pydantic request and response schemas for the FinAlly backend API."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,9}$")


def normalize_ticker(value: str) -> str:
    """Normalize and validate a stock ticker symbol."""
    cleaned = value.strip().upper()
    if not TICKER_PATTERN.match(cleaned):
        raise ValueError(
            "Ticker must be 1-10 alphanumeric characters (dots or hyphens allowed)"
        )
    return cleaned


class TradeRequest(BaseModel):
    """Request body for executing a manual trade."""

    ticker: str
    quantity: float = Field(..., gt=0, description="Number of shares to trade")
    side: Literal["buy", "sell"]

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        return normalize_ticker(v)


class WatchlistRequest(BaseModel):
    """Request body for adding a ticker to the watchlist."""

    ticker: str

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        return normalize_ticker(v)


class ChatRequest(BaseModel):
    """Request body for sending a message to the AI trading assistant."""

    message: str = Field(..., min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def validate_message(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Message cannot be empty")
        return stripped


class TradeAction(BaseModel):
    """Structured trade instruction produced by the LLM."""

    ticker: str
    side: Literal["buy", "sell"]
    quantity: float = Field(..., gt=0)


class WatchlistAction(BaseModel):
    """Structured watchlist change produced by the LLM."""

    ticker: str
    action: Literal["add", "remove"]


class ChatLLMResponse(BaseModel):
    """Structured output schema expected from the LLM."""

    message: str
    trades: list[TradeAction] = Field(default_factory=list)
    watchlist_changes: list[WatchlistAction] = Field(default_factory=list)
