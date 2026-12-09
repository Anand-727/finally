"use client";

import React, { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

interface TradeBarProps {
  selectedTicker: string;
  currentPrice: number | null;
  cashBalance: number;
  heldQuantity: number;
  onTrade: (ticker: string, side: "buy" | "sell", quantity: number) => Promise<void>;
}

export function TradeBar({
  selectedTicker,
  currentPrice,
  cashBalance,
  heldQuantity,
  onTrade,
}: TradeBarProps) {
  const [ticker, setTicker] = useState(selectedTicker);
  const [quantity, setQuantity] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setTicker(selectedTicker);
  }, [selectedTicker]);

  const parsedQty = Number(quantity);
  const estTotal =
    currentPrice && Number.isFinite(parsedQty) && parsedQty > 0
      ? currentPrice * parsedQty
      : null;

  const maxBuyShares =
    currentPrice && currentPrice > 0
      ? Math.max(0, Math.floor((cashBalance / currentPrice) * 100) / 100)
      : 0;

  function setPercentBuy(pct: number) {
    if (!currentPrice || currentPrice <= 0) return;
    const raw = (cashBalance * pct) / currentPrice;
    const floored = Math.floor(raw * 100) / 100;
    setQuantity(floored > 0 ? String(floored) : "0");
  }

  function setPercentSell(pct: number) {
    if (heldQuantity <= 0) return;
    const qty = pct === 1 ? heldQuantity : Math.floor(heldQuantity * pct * 10000) / 10000;
    setQuantity(qty > 0 ? String(qty) : "0");
  }

  async function submitOrder(side: "buy" | "sell") {
    const cleanTicker = ticker.trim().toUpperCase();
    const qty = Number(quantity);
    if (!cleanTicker) {
      setFeedback({ type: "error", text: "Enter a ticker symbol." });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setFeedback({ type: "error", text: "Enter a positive quantity." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await onTrade(cleanTicker, side, qty);
      setFeedback({
        type: "success",
        text: `${side.toUpperCase()} ${qty} ${cleanTicker} filled`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Order failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      data-testid="trade-bar"
      className="terminal-panel px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#ecad0a]">
            Order Ticket · MKT
          </span>

          <div className="flex items-center gap-1">
            <label htmlFor="trade-ticker" className="text-[10px] font-semibold uppercase text-[#8b949e]">
              Sym
            </label>
            <input
              id="trade-ticker"
              data-testid="trade-ticker-input"
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              maxLength={10}
              className="w-18 rounded border border-[#1f293b] bg-[#090d14] px-2 py-1 font-mono text-xs font-bold text-[#e6edf3] focus:border-[#209dd7] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <label htmlFor="trade-qty" className="text-[10px] font-semibold uppercase text-[#8b949e]">
              Qty
            </label>
            <input
              id="trade-qty"
              data-testid="trade-qty-input"
              type="number"
              min="0.01"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-20 rounded border border-[#1f293b] bg-[#090d14] px-2 py-1 font-mono-tabular text-xs text-[#e6edf3] focus:border-[#209dd7] focus:outline-none"
            />
          </div>

          <div className="hidden items-center gap-1 md:flex">
            {[1, 5, 10, 25].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQuantity(String(preset))}
                className="rounded border border-[#1f293b] bg-[#090d14] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8b949e] hover:border-[#209dd7] hover:text-[#e6edf3]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={submitting}
              data-testid="trade-buy-btn"
              onClick={() => void submitOrder("buy")}
              className="flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 font-mono text-xs font-bold tracking-wide text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              BUY
            </button>
            <button
              type="button"
              disabled={submitting}
              data-testid="trade-sell-btn"
              onClick={() => void submitOrder("sell")}
              className="flex items-center gap-1 rounded bg-red-600 px-3 py-1 font-mono text-xs font-bold tracking-wide text-white transition-colors hover:bg-red-500 disabled:opacity-50"
            >
              <ArrowDownRight className="h-3.5 w-3.5" />
              SELL
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#8b949e]">
          {estTotal !== null && (
            <span>
              Est:{" "}
              <strong className="font-mono-tabular text-[#e6edf3]">
                ${estTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </span>
          )}
          <span>
            Pos:{" "}
            <strong className="font-mono-tabular text-[#e6edf3]">
              {heldQuantity} sh
            </strong>
          </span>
          <span>
            Cash:{" "}
            <strong className="font-mono-tabular text-[#e6edf3]">
              ${cashBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </span>
        </div>
      </div>

      {/* Interactive Allocation Slider & Quick-Percent Sizing */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#172030] pt-2 text-[10px]">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-mono uppercase text-[#6e7681]">Buy % Cash:</span>
          {[
            [0.1, "10%"],
            [0.25, "25%"],
            [0.5, "50%"],
            [1, "MAX"],
          ].map(([pct, label]) => (
            <button
              key={String(label)}
              type="button"
              disabled={!currentPrice || currentPrice <= 0}
              data-testid={`trade-buy-pct-${label}`}
              onClick={() => setPercentBuy(Number(pct))}
              className="rounded border border-emerald-500/30 bg-emerald-500/5 px-1.5 py-0.5 font-mono text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-35"
            >
              {label}
            </button>
          ))}

          {heldQuantity > 0 && (
            <>
              <span className="ml-2 mr-1 font-mono uppercase text-[#6e7681]">Sell Pos:</span>
              {[
                [0.25, "25%"],
                [0.5, "50%"],
                [1, "ALL"],
              ].map(([pct, label]) => (
                <button
                  key={String(label)}
                  type="button"
                  data-testid={`trade-sell-pct-${label}`}
                  onClick={() => setPercentSell(Number(pct))}
                  className="rounded border border-red-500/30 bg-red-500/5 px-1.5 py-0.5 font-mono text-red-400 transition-colors hover:bg-red-500/20"
                >
                  {label}
                </button>
              ))}
            </>
          )}
        </div>

        {maxBuyShares >= 1 && (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[#6e7681]">Size Slider</span>
            <input
              type="range"
              aria-label="Order quantity slider"
              min={1}
              max={Math.max(1, Math.floor(maxBuyShares))}
              step={1}
              value={Math.min(Math.max(1, Math.floor(parsedQty || 1)), Math.max(1, Math.floor(maxBuyShares)))}
              onChange={(e) => setQuantity(e.target.value)}
              className="h-1 w-24 cursor-pointer accent-[#209dd7]"
            />
          </div>
        )}
      </div>

      {feedback && (
        <div
          data-testid="trade-feedback"
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-2 rounded px-2.5 py-1 font-mono text-xs font-medium ${
            feedback.type === "success"
              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border border-red-500/30 bg-red-500/10 text-red-400"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
}
