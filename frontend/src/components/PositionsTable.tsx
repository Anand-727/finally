"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import type { PortfolioState, Position, TradeRecord } from "@/types/trading";

export interface MarketTapeEvent {
  id: string;
  ticker: string;
  kind: "surge" | "drop" | "trade";
  message: string;
  timestamp: string;
}

interface PositionsTableProps {
  positions: Position[];
  recentTrades: TradeRecord[];
  portfolio?: PortfolioState;
  tapeEvents?: MarketTapeEvent[];
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  onQuickTrade?: (ticker: string, side: "buy" | "sell", quantity: number) => Promise<void>;
}

type SortCol = "ticker" | "market_value" | "unrealized_pnl" | "unrealized_pnl_percent" | "weight";
type LedgerTab = "positions" | "trades" | "analytics" | "tape";

export function PositionsTable({
  positions,
  recentTrades,
  portfolio,
  tapeEvents = [],
  selectedTicker,
  onSelectTicker,
  onQuickTrade,
}: PositionsTableProps) {
  const [tab, setTab] = useState<LedgerTab>("positions");
  const [sortCol, setSortCol] = useState<SortCol>("ticker");
  const [sortAsc, setSortAsc] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function toggleSort(col: SortCol) {
    if (sortCol === col) {
      setSortAsc((v) => !v);
    } else {
      setSortCol(col);
      setSortAsc(col === "ticker");
    }
  }

  const sortedPositions = useMemo(() => {
    return [...positions].sort((a, b) => {
      const cmp =
        sortCol === "ticker"
          ? a.ticker.localeCompare(b.ticker)
          : a[sortCol] - b[sortCol];
      return sortAsc ? cmp : -cmp;
    });
  }, [positions, sortCol, sortAsc]);

  const analytics = useMemo(() => {
    const totalVal = portfolio?.total_value ?? 10000;
    const cashVal = portfolio?.cash_balance ?? totalVal;
    const posVal = portfolio?.positions_value ?? positions.reduce((s, p) => s + p.market_value, 0);
    const costBasis = positions.reduce((s, p) => s + p.quantity * p.avg_cost, 0);
    const winners = positions.filter((p) => p.unrealized_pnl > 0).length;
    const winRate = positions.length > 0 ? (winners / positions.length) * 100 : 0;
    const sortedByPnl = [...positions].sort((a, b) => b.unrealized_pnl_percent - a.unrealized_pnl_percent);
    const best = sortedByPnl[0] ?? null;
    const worst = sortedByPnl[sortedByPnl.length - 1] ?? null;
    const largest = [...positions].sort((a, b) => b.weight - a.weight)[0] ?? null;
    const cashPct = totalVal > 0 ? (cashVal / totalVal) * 100 : 100;
    const equityPct = totalVal > 0 ? (posVal / totalVal) * 100 : 0;

    return {
      costBasis,
      posVal,
      cashPct,
      equityPct,
      winners,
      winRate,
      best,
      worst,
      largest,
    };
  }, [positions, portfolio]);

  async function runQuickTrade(
    e: React.MouseEvent,
    ticker: string,
    side: "buy" | "sell",
    quantity: number,
    actionKey: string
  ) {
    e.stopPropagation();
    if (!onQuickTrade || quantity <= 0) return;
    setBusyKey(actionKey);
    try {
      await onQuickTrade(ticker, side, quantity);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section
      data-testid="positions-table"
      className="terminal-panel flex flex-col overflow-hidden"
    >
      <div className="terminal-header flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("positions")}
            className={`rounded px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
              tab === "positions"
                ? "bg-[#209dd7]/20 text-[#209dd7]"
                : "text-[#8b949e] hover:text-[#e6edf3]"
            }`}
          >
            Positions ({positions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("trades")}
            className={`rounded px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
              tab === "trades"
                ? "bg-[#209dd7]/20 text-[#209dd7]"
                : "text-[#8b949e] hover:text-[#e6edf3]"
            }`}
          >
            Executions ({recentTrades.length})
          </button>
          <button
            type="button"
            data-testid="tab-analytics-btn"
            onClick={() => setTab("analytics")}
            className={`rounded px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
              tab === "analytics"
                ? "bg-[#ecad0a]/20 text-[#ecad0a]"
                : "text-[#8b949e] hover:text-[#e6edf3]"
            }`}
          >
            Risk &amp; Metrics
          </button>
          <button
            type="button"
            data-testid="tab-tape-btn"
            onClick={() => setTab("tape")}
            className={`rounded px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
              tab === "tape"
                ? "bg-[#753991]/30 text-[#d2a8ff]"
                : "text-[#8b949e] hover:text-[#e6edf3]"
            }`}
          >
            Market Tape ({tapeEvents.length})
          </button>
        </div>
      </div>

      <div className="max-h-[230px] overflow-x-auto overflow-y-auto">
        {tab === "positions" && (
          positions.length === 0 ? (
            <div className="p-5 text-center text-xs text-[#8b949e]">
              No open positions. Submit a market order or instruct AI Copilot to open a position.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#121a28] font-mono text-[10px] uppercase tracking-wider text-[#8b949e]">
                <tr>
                  <th className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => toggleSort("ticker")}
                      className="inline-flex items-center gap-1 hover:text-[#e6edf3]"
                    >
                      Symbol <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Avg Cost</th>
                  <th className="px-3 py-2 text-right">Last</th>
                  <th className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("market_value")}
                      className="inline-flex items-center gap-1 hover:text-[#e6edf3]"
                    >
                      Mkt Val <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("unrealized_pnl")}
                      className="inline-flex items-center gap-1 hover:text-[#e6edf3]"
                    >
                      Unreal P&amp;L <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("unrealized_pnl_percent")}
                      className="inline-flex items-center gap-1 hover:text-[#e6edf3]"
                    >
                      % Chg <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("weight")}
                      className="inline-flex items-center gap-1 hover:text-[#e6edf3]"
                    >
                      Weight <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  {onQuickTrade && <th className="px-3 py-2 text-right">Quick Act</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172030]">
                {sortedPositions.map((pos) => {
                  const positive = pos.unrealized_pnl >= 0;
                  const isSelected = pos.ticker === selectedTicker;
                  return (
                    <tr
                      key={pos.ticker}
                      data-testid={`position-row-${pos.ticker}`}
                      onClick={() => onSelectTicker(pos.ticker)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-[#162032]" : "hover:bg-[#131b29]"
                      }`}
                    >
                      <td className="px-3 py-2 font-mono font-bold text-[#ecad0a]">
                        {pos.ticker}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular">
                        {pos.quantity}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-[#8b949e]">
                        ${pos.avg_cost.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular">
                        ${pos.current_price.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular">
                        ${pos.market_value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono-tabular font-semibold ${
                          positive ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {positive ? "+" : ""}${pos.unrealized_pnl.toFixed(2)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono-tabular font-semibold ${
                          positive ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {positive ? "+" : ""}
                        {pos.unrealized_pnl_percent.toFixed(2)}%
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-[#8b949e]">
                        {pos.weight.toFixed(1)}%
                      </td>
                      {onQuickTrade && (
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              data-testid={`position-add-${pos.ticker}`}
                              onClick={(e) =>
                                void runQuickTrade(e, pos.ticker, "buy", 1, `add-${pos.ticker}`)
                              }
                              className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400 hover:bg-emerald-500 hover:text-[#090d14] disabled:opacity-40"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              data-testid={`position-close-${pos.ticker}`}
                              onClick={(e) =>
                                void runQuickTrade(
                                  e,
                                  pos.ticker,
                                  "sell",
                                  pos.quantity,
                                  `close-${pos.ticker}`
                                )
                              }
                              className="rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-400 hover:bg-red-500 hover:text-white disabled:opacity-40"
                            >
                              Close
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        )}

        {tab === "trades" && (
          recentTrades.length === 0 ? (
            <div className="p-5 text-center text-xs text-[#8b949e]">
              No executions logged yet.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#121a28] font-mono text-[10px] uppercase tracking-wider text-[#8b949e]">
                <tr>
                  <th className="px-3 py-2">Side</th>
                  <th className="px-3 py-2">Symbol</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Fill</th>
                  <th className="px-3 py-2 text-right">Notional</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172030]">
                {recentTrades.map((t) => (
                  <tr key={t.id} className="hover:bg-[#131b29]">
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          t.side === "buy"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-red-500/15 text-red-400"
                        }`}
                      >
                        {t.side}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-[#e6edf3]">
                      {t.ticker}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {t.quantity}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      ${t.price.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      ${(t.quantity * t.price).toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-[11px] text-[#8b949e]">
                      {new Date(t.executed_at).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {tab === "analytics" && (
          <div
            data-testid="portfolio-analytics-grid"
            className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4"
          >
            <div className="rounded border border-[#1f293b] bg-[#090d14] p-2.5">
              <div className="font-mono text-[9px] uppercase text-[#8b949e]">Equity Exposure</div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-[#209dd7]">
                {analytics.equityPct.toFixed(1)}%
              </div>
              <div className="font-mono-tabular text-[10px] text-[#6e7681]">
                ${analytics.posVal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            <div className="rounded border border-[#1f293b] bg-[#090d14] p-2.5">
              <div className="font-mono text-[9px] uppercase text-[#8b949e]">Cash Reserve</div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-[#ecad0a]">
                {analytics.cashPct.toFixed(1)}%
              </div>
              <div className="font-mono-tabular text-[10px] text-[#6e7681]">
                Cost Basis ${analytics.costBasis.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            <div className="rounded border border-[#1f293b] bg-[#090d14] p-2.5">
              <div className="font-mono text-[9px] uppercase text-[#8b949e]">Open Win Rate</div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-emerald-400">
                {analytics.winRate.toFixed(0)}%
              </div>
              <div className="font-mono-tabular text-[10px] text-[#6e7681]">
                {analytics.winners}/{positions.length} profitable
              </div>
            </div>

            <div className="rounded border border-[#1f293b] bg-[#090d14] p-2.5">
              <div className="font-mono text-[9px] uppercase text-[#8b949e]">Top Concentration</div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-[#e6edf3]">
                {analytics.largest ? `${analytics.largest.ticker} (${analytics.largest.weight.toFixed(1)}%)` : "—"}
              </div>
              <div className="font-mono-tabular text-[10px] text-[#6e7681]">
                Best: {analytics.best ? `${analytics.best.ticker} (${analytics.best.unrealized_pnl_percent >= 0 ? "+" : ""}${analytics.best.unrealized_pnl_percent.toFixed(1)}%)` : "—"}
              </div>
            </div>
          </div>
        )}

        {tab === "tape" && (
          tapeEvents.length === 0 ? (
            <div className="p-5 text-center text-xs text-[#8b949e]">
              Listening to SSE stream for notable price moves and execution events...
            </div>
          ) : (
            <div className="divide-y divide-[#172030]">
              {tapeEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectTicker(ev.ticker)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-[#131b29]"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                        ev.kind === "surge"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : ev.kind === "drop"
                          ? "bg-red-500/15 text-red-400"
                          : "bg-[#209dd7]/15 text-[#79c0ff]"
                      }`}
                    >
                      {ev.kind}
                    </span>
                    <span className="font-mono font-bold text-[#ecad0a]">{ev.ticker}</span>
                    <span className="text-[#e6edf3]">{ev.message}</span>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[10px] text-[#6e7681]">
                    {ev.timestamp}
                  </span>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </section>
  );
}
