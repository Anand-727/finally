"use client";

import React from "react";
import { Flame, TrendingDown, TrendingUp } from "lucide-react";
import type { PortfolioState, PricePoint, WatchlistItem } from "@/types/trading";

interface MarketPulseBarProps {
  watchlist: WatchlistItem[];
  priceHistory: Record<string, PricePoint[]>;
  portfolio: PortfolioState;
  onSelectTicker: (ticker: string) => void;
}

export const MarketPulseBar = React.memo(function MarketPulseBar({
  watchlist,
  priceHistory,
  portfolio,
  onSelectTicker,
}: MarketPulseBarProps) {
  const priced = watchlist.filter((w) => w.price !== null);
  if (priced.length === 0) return null;

  const withSessionDelta = priced.map((item) => {
    const pts = priceHistory[item.ticker] ?? [];
    const first = pts[0]?.value ?? item.previous_price ?? item.price ?? 0;
    const last = pts[pts.length - 1]?.value ?? item.price ?? 0;
    const pct = first > 0 ? ((last - first) / first) * 100 : item.change_percent;
    return { item, pct };
  });

  const advancers = withSessionDelta.filter((x) => x.pct > 0.001).length;
  const decliners = withSessionDelta.filter((x) => x.pct < -0.001).length;
  const sorted = [...withSessionDelta].sort((a, b) => b.pct - a.pct);
  const topGainer = sorted[0];
  const topLoser = sorted[sorted.length - 1];

  const breadthPct = priced.length > 0 ? (advancers / priced.length) * 100 : 50;

  return (
    <section
      data-testid="market-pulse-bar"
      className="terminal-panel flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8b949e]">
            Breadth
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular font-semibold text-emerald-400">
              {advancers}↑
            </span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-red-500/40">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${breadthPct}%` }}
              />
            </div>
            <span className="font-mono-tabular font-semibold text-red-400">
              {decliners}↓
            </span>
          </div>
        </div>

        {topGainer && (
          <button
            type="button"
            onClick={() => onSelectTicker(topGainer.item.ticker)}
            className="flex items-center gap-1.5 rounded border border-emerald-500/25 bg-emerald-500/5 px-2 py-0.5 font-mono-tabular transition-colors hover:border-emerald-400"
          >
            <TrendingUp className="h-3 w-3 text-emerald-400" />
            <span className="text-[#8b949e]">Leader</span>
            <strong className="text-[#e6edf3]">{topGainer.item.ticker}</strong>
            <span className="text-emerald-400">
              {topGainer.pct >= 0 ? "+" : ""}
              {topGainer.pct.toFixed(2)}%
            </span>
          </button>
        )}

        {topLoser && topLoser.item.ticker !== topGainer?.item.ticker && (
          <button
            type="button"
            onClick={() => onSelectTicker(topLoser.item.ticker)}
            className="flex items-center gap-1.5 rounded border border-red-500/25 bg-red-500/5 px-2 py-0.5 font-mono-tabular transition-colors hover:border-red-400"
          >
            <TrendingDown className="h-3 w-3 text-red-400" />
            <span className="text-[#8b949e]">Laggard</span>
            <strong className="text-[#e6edf3]">{topLoser.item.ticker}</strong>
            <span className="text-red-400">
              {topLoser.pct >= 0 ? "+" : ""}
              {topLoser.pct.toFixed(2)}%
            </span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 font-mono-tabular text-[10px] text-[#8b949e]">
        <span className="flex items-center gap-1">
          <Flame className="h-3 w-3 text-[#ecad0a]" />
          Active Bags: <strong className="text-[#e6edf3]">{portfolio.positions.length}</strong>
        </span>
        <span>
          Fills: <strong className="text-[#e6edf3]">{portfolio.recent_trades.length}</strong>
        </span>
        <span className="hidden sm:inline">
          Fee Tier: <strong className="text-emerald-400">$0.00</strong>
        </span>
      </div>
    </section>
  );
});
