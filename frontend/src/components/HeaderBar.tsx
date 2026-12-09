"use client";

import React from "react";
import { Activity, Bot, LayoutGrid, Maximize2, PanelRightClose, PanelRightOpen, Wallet } from "lucide-react";
import type { ConnectionStatus, WatchlistItem } from "@/types/trading";

interface HeaderBarProps {
  totalValue: number;
  cashBalance: number;
  positionsValue?: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  connectionStatus: ConnectionStatus;
  isChatOpen: boolean;
  onToggleChat: () => void;
  watchlist?: WatchlistItem[];
  selectedTicker?: string;
  onSelectTicker?: (ticker: string) => void;
  compactMode?: boolean;
  onToggleCompactMode?: () => void;
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

const STATUS_CONFIG: Record<
  ConnectionStatus,
  { dotClass: string; label: string; textClass: string }
> = {
  connected: {
    dotClass: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]",
    label: "LIVE",
    textClass: "text-emerald-400",
  },
  reconnecting: {
    dotClass: "bg-[#ecad0a] animate-pulse shadow-[0_0_6px_rgba(236,173,10,0.75)]",
    label: "RECONNECTING",
    textClass: "text-[#ecad0a]",
  },
  disconnected: {
    dotClass: "bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.75)]",
    label: "DISCONNECTED",
    textClass: "text-red-400",
  },
};

export function HeaderBar({
  totalValue,
  cashBalance,
  positionsValue,
  unrealizedPnl,
  unrealizedPnlPercent,
  connectionStatus,
  isChatOpen,
  onToggleChat,
  watchlist = [],
  selectedTicker,
  onSelectTicker,
  compactMode = false,
  onToggleCompactMode,
}: HeaderBarProps) {
  const statusInfo = STATUS_CONFIG[connectionStatus];
  const pnlPositive = unrealizedPnl >= 0;
  const invested = positionsValue ?? Math.max(0, totalValue - cashBalance);
  const investedPct = totalValue > 0 ? Math.min(100, Math.max(0, (invested / totalValue) * 100)) : 0;

  const topMovers = [...watchlist]
    .filter((w) => w.price !== null)
    .sort((a, b) => Math.abs(b.change_percent) - Math.abs(a.change_percent))
    .slice(0, 5);

  return (
    <header className="border-b border-[#1f293b] bg-[#0f1520]/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded bg-[#ecad0a] font-mono text-xs font-black tracking-tight text-[#090d14]">
              FA
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold tracking-[0.14em] text-[#e6edf3]">
                FINALLY
              </span>
              <span className="rounded border border-[#ecad0a]/40 bg-[#ecad0a]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#ecad0a]">
                DESK PRO
              </span>
            </div>
          </div>

          <div className="h-5 w-px bg-[#1f293b]" />

          <div
            data-testid="connection-status"
            className="flex items-center gap-1.5 rounded border border-[#1f293b] bg-[#090d14] px-2 py-0.5 text-[11px] font-medium"
            title={`Market feed: ${statusInfo.label}`}
          >
            <span
              data-testid="connection-dot"
              className={`inline-block h-2 w-2 rounded-full ${statusInfo.dotClass}`}
            />
            <span className={`font-mono-tabular text-[10px] font-semibold tracking-wider ${statusInfo.textClass}`}>
              {statusInfo.label}
            </span>
          </div>

          {/* Capital Deployment Progress Bar */}
          <div
            className="hidden items-center gap-2 rounded border border-[#1f293b] bg-[#090d14] px-2.5 py-1 xl:flex"
            title={`Invested: ${investedPct.toFixed(1)}% (${formatCurrency(invested)}) · Cash: ${(100 - investedPct).toFixed(1)}% (${formatCurrency(cashBalance)})`}
          >
            <span className="font-mono text-[9px] uppercase tracking-wider text-[#8b949e]">
              Deployed
            </span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#1f293b]">
              <div
                className="h-full bg-[#209dd7] transition-all duration-300"
                style={{ width: `${investedPct}%` }}
              />
            </div>
            <span className="font-mono-tabular text-[10px] font-semibold text-[#e6edf3]">
              {investedPct.toFixed(0)}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-[#209dd7]" />
            <div className="flex flex-col">
              <span className="text-[9px] font-semibold uppercase tracking-widest text-[#8b949e]">
                Net Liquidation
              </span>
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="portfolio-total-value"
                  className="font-mono-tabular text-sm font-bold text-[#e6edf3]"
                >
                  {formatCurrency(totalValue)}
                </span>
                <span
                  data-testid="portfolio-total-pnl"
                  className={`font-mono-tabular text-[11px] font-semibold ${
                    pnlPositive ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {pnlPositive ? "+" : ""}
                  {formatCurrency(unrealizedPnl)} ({pnlPositive ? "+" : ""}
                  {unrealizedPnlPercent.toFixed(2)}%)
                </span>
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-[#1f293b]" />

          <div className="flex items-center gap-2">
            <Wallet className="h-3.5 w-3.5 text-[#ecad0a]" />
            <div className="flex flex-col">
              <span className="text-[9px] font-semibold uppercase tracking-widest text-[#8b949e]">
                Buying Power
              </span>
              <span
                data-testid="cash-balance"
                className="font-mono-tabular text-sm font-bold text-[#e6edf3]"
              >
                {formatCurrency(cashBalance)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onToggleCompactMode && (
              <button
                type="button"
                onClick={onToggleCompactMode}
                title={compactMode ? "Show all panels" : "Focus chart & execution"}
                className="flex items-center gap-1 rounded border border-[#2a374e] bg-[#151d2b] px-2 py-1 text-[11px] font-semibold text-[#8b949e] transition-colors hover:border-[#ecad0a] hover:text-[#ecad0a]"
              >
                {compactMode ? (
                  <LayoutGrid className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{compactMode ? "Full Desk" : "Focus"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleChat}
              data-testid="toggle-chat-btn"
              className="flex items-center gap-1.5 rounded border border-[#2a374e] bg-[#151d2b] px-2.5 py-1 text-xs font-semibold text-[#e6edf3] transition-colors hover:border-[#209dd7] hover:text-[#209dd7]"
            >
              <Bot className="h-3.5 w-3.5 text-[#209dd7]" />
              <span>AI Copilot</span>
              {isChatOpen ? (
                <PanelRightClose className="h-3.5 w-3.5 text-[#8b949e]" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5 text-[#8b949e]" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Quick-Jump Market Tape */}
      {topMovers.length > 0 && onSelectTicker && (
        <div className="flex items-center gap-2 overflow-x-auto border-t border-[#172030] bg-[#0b1018] px-4 py-1 text-[11px]">
          <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-widest text-[#6e7681]">
            Tape Jump
          </span>
          <div className="flex items-center gap-1.5">
            {topMovers.map((item) => {
              const isSelected = item.ticker === selectedTicker;
              const up = item.direction === "up";
              const down = item.direction === "down";
              return (
                <button
                  key={item.ticker}
                  type="button"
                  onClick={() => onSelectTicker(item.ticker)}
                  className={`flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 font-mono-tabular transition-colors ${
                    isSelected
                      ? "border-[#ecad0a]/60 bg-[#ecad0a]/10 text-[#ecad0a]"
                      : "border-[#1f293b] bg-[#0f1520] text-[#e6edf3] hover:border-[#209dd7]"
                  }`}
                >
                  <span className="font-bold">{item.ticker}</span>
                  <span>${item.price?.toFixed(2)}</span>
                  <span
                    className={
                      up ? "text-emerald-400" : down ? "text-red-400" : "text-[#8b949e]"
                    }
                  >
                    {item.change_percent >= 0 ? "+" : ""}
                    {item.change_percent.toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
