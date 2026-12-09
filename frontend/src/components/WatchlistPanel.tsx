"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Plus, Search, X } from "lucide-react";
import type { PricePoint, WatchlistItem } from "@/types/trading";
import { getTickerMeta, POPULAR_SUGGESTIONS } from "@/lib/marketMeta";
import { Sparkline } from "./Sparkline";

interface WatchlistPanelProps {
  items: WatchlistItem[];
  selectedTicker: string;
  priceHistory: Record<string, PricePoint[]>;
  onSelectTicker: (ticker: string) => void;
  onAddTicker: (ticker: string) => Promise<void>;
  onRemoveTicker: (ticker: string) => Promise<void>;
  onQuickBuy?: (ticker: string) => Promise<void>;
}

type SortKey = "default" | "ticker" | "price" | "change";

export function WatchlistPanel({
  items,
  selectedTicker,
  priceHistory,
  onSelectTicker,
  onAddTicker,
  onRemoveTicker,
  onQuickBuy,
}: WatchlistPanelProps) {
  const [newTicker, setNewTicker] = useState("");
  const [filterText, setFilterText] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [sortAsc, setSortAsc] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flashMap, setFlashMap] = useState<Record<string, "up" | "down">>({});
  const prevPricesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const nextFlash: Record<string, "up" | "down"> = {};
    for (const item of items) {
      if (item.price === null) continue;
      const prev = prevPricesRef.current[item.ticker];
      if (prev !== undefined && item.price !== prev) {
        nextFlash[item.ticker] = item.price > prev ? "up" : "down";
      }
      prevPricesRef.current[item.ticker] = item.price;
    }

    if (Object.keys(nextFlash).length === 0) return;

    setFlashMap((curr) => ({ ...curr, ...nextFlash }));
    const timer = setTimeout(() => {
      setFlashMap((curr) => {
        const updated = { ...curr };
        for (const ticker of Object.keys(nextFlash)) {
          delete updated[ticker];
        }
        return updated;
      });
    }, 520);

    return () => clearTimeout(timer);
  }, [items]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTicker.trim().toUpperCase();
    if (!cleaned) return;
    setAdding(true);
    setError(null);
    try {
      await onAddTicker(cleaned);
      setNewTicker("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add ticker");
    } finally {
      setAdding(false);
    }
  }

  function handleSortToggle(key: SortKey) {
    if (sortKey === key) {
      if (key === "default") return;
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === "ticker");
    }
  }

  const availableSuggestions = useMemo(() => {
    const existing = new Set(items.map((i) => i.ticker));
    return POPULAR_SUGGESTIONS.filter((sym) => !existing.has(sym));
  }, [items]);

  const displayedItems = useMemo(() => {
    const q = filterText.trim().toUpperCase();
    const filtered = q
      ? items.filter((item) => item.ticker.includes(q))
      : items;

    if (sortKey === "default") return filtered;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "ticker") {
        cmp = a.ticker.localeCompare(b.ticker);
      } else if (sortKey === "price") {
        cmp = (a.price ?? 0) - (b.price ?? 0);
      } else {
        cmp = a.change_percent - b.change_percent;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [items, filterText, sortKey, sortAsc]);

  return (
    <section
      data-testid="watchlist-panel"
      className="terminal-panel flex h-full flex-col overflow-hidden"
    >
      <div className="terminal-header flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[#209dd7]" />
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#e6edf3]">
            Market Watch
          </h2>
        </div>
        <span className="font-mono-tabular text-[10px] text-[#8b949e]">
          {displayedItems.length}/{items.length}
        </span>
      </div>

      {/* Add Symbol + Filter Controls */}
      <div className="space-y-1.5 border-b border-[#1f293b] px-2.5 py-2">
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
            placeholder="Add symbol (e.g. PYPL)"
            aria-label="Add ticker symbol"
            data-testid="watchlist-add-input"
            maxLength={10}
            className="w-full rounded border border-[#1f293b] bg-[#090d14] px-2.5 py-1 font-mono text-xs text-[#e6edf3] placeholder-[#6e7681] focus:border-[#209dd7] focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding || !newTicker.trim()}
            data-testid="watchlist-add-btn"
            aria-label="Add to watchlist"
            className="flex items-center justify-center rounded bg-[#753991] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#8944aa] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6e7681]" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value.toUpperCase())}
              placeholder="Filter..."
              aria-label="Filter watchlist"
              data-testid="watchlist-filter-input"
              className="w-full rounded border border-[#1f293b] bg-[#090d14] py-0.5 pl-6 pr-2 font-mono text-[11px] text-[#e6edf3] placeholder-[#6e7681] focus:border-[#209dd7] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                ["default", "List"],
                ["ticker", "A-Z"],
                ["change", "%"],
              ] as Array<[SortKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSortToggle(key)}
                data-testid={`watchlist-sort-${key}`}
                className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                  sortKey === key
                    ? "border-[#209dd7] bg-[#209dd7]/15 text-[#209dd7]"
                    : "border-[#1f293b] bg-[#090d14] text-[#8b949e] hover:text-[#e6edf3]"
                }`}
              >
                {label}
                {sortKey === key && key !== "default" && (
                  <ArrowUpDown className="h-2.5 w-2.5" />
                )}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="text-[11px] text-red-400" role="alert">
            {error}
          </p>
        )}

        {availableSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <span className="font-mono text-[9px] uppercase text-[#6e7681]">Quick:</span>
            {availableSuggestions.map((sym) => (
              <button
                key={sym}
                type="button"
                disabled={adding}
                onClick={() => void onAddTicker(sym)}
                className="rounded border border-[#1f293b] bg-[#090d14] px-1.5 py-0.5 font-mono text-[9px] text-[#8b949e] transition-colors hover:border-[#ecad0a] hover:text-[#ecad0a] disabled:opacity-40"
              >
                +{sym}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-b border-[#1f293b] bg-[#0c111a] px-3 py-1 text-[9px] font-semibold uppercase tracking-wider text-[#6e7681]">
        <span>Symbol / Chg</span>
        <span>Tape</span>
        <span>Last / Act</span>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#172030]">
        {displayedItems.length === 0 ? (
          <div className="p-4 text-center text-xs text-[#8b949e]">
            {items.length === 0
              ? "Watchlist empty. Add a symbol above."
              : "No matching symbols."}
          </div>
        ) : (
          displayedItems.map((item) => {
            const isSelected = item.ticker === selectedTicker;
            const flash = flashMap[item.ticker];
            const flashClass =
              flash === "up"
                ? "price-flash-up"
                : flash === "down"
                ? "price-flash-down"
                : "";

            const historyPts = priceHistory[item.ticker] ?? [];
            const sparkValues = historyPts.slice(-30).map((p) => p.value);
            const firstPrice = sparkValues[0] ?? item.price ?? 0;
            const lastPrice = sparkValues[sparkValues.length - 1] ?? item.price ?? 0;
            const sessionDeltaPct =
              firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : item.change_percent;
            const isPositive = sessionDeltaPct >= 0;
            const meta = getTickerMeta(item.ticker);

            return (
              <div
                key={item.ticker}
                data-testid={`watchlist-row-${item.ticker}`}
                onClick={() => onSelectTicker(item.ticker)}
                className={`group flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 transition-colors ${flashClass} ${
                  isSelected
                    ? "border-l-2 border-l-[#ecad0a] bg-[#162032]"
                    : "hover:bg-[#131b29]"
                }`}
              >
                <div className="min-w-[74px]">
                  <div className="font-mono text-xs font-bold tracking-wide text-[#e6edf3]">
                    {item.ticker}
                  </div>
                  <div className="truncate max-w-[82px] text-[9px] text-[#6e7681]">
                    {meta.sector}
                  </div>
                  <div
                    className={`font-mono-tabular text-[10px] font-medium ${
                      isPositive ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    {sessionDeltaPct.toFixed(2)}%
                  </div>
                </div>

                <div className="flex items-center">
                  <Sparkline values={sparkValues} positive={isPositive} />
                </div>

                <div className="flex items-center gap-1">
                  <div className="text-right">
                    <div
                      data-testid={`watchlist-price-${item.ticker}`}
                      className={`font-mono-tabular text-xs font-semibold ${
                        item.direction === "up"
                          ? "text-emerald-400"
                          : item.direction === "down"
                          ? "text-red-400"
                          : "text-[#e6edf3]"
                      }`}
                    >
                      {item.price !== null ? `$${item.price.toFixed(2)}` : "—"}
                    </div>
                  </div>
                  {onQuickBuy && (
                    <button
                      type="button"
                      title={`Quick buy 1 ${item.ticker}`}
                      aria-label={`Quick buy 1 ${item.ticker}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onQuickBuy(item.ticker);
                      }}
                      className="hidden rounded border border-emerald-500/40 bg-emerald-500/10 px-1 py-0.5 font-mono text-[9px] font-bold text-emerald-400 transition-colors hover:bg-emerald-500 hover:text-[#090d14] group-hover:inline-block"
                    >
                      +1
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${item.ticker}`}
                    data-testid={`watchlist-remove-${item.ticker}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void onRemoveTicker(item.ticker);
                    }}
                    className="rounded p-0.5 text-[#6e7681] opacity-55 transition-colors hover:bg-[#1f293b] hover:text-red-400 group-hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
