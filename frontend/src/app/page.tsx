"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AiChatPanel } from "@/components/AiChatPanel";
import { HeaderBar } from "@/components/HeaderBar";
import { MainTickerChart } from "@/components/MainTickerChart";
import { MarketPulseBar } from "@/components/MarketPulseBar";
import { PortfolioHeatmap } from "@/components/PortfolioHeatmap";
import { PortfolioPnlChart } from "@/components/PortfolioPnlChart";
import { PositionsTable, type MarketTapeEvent } from "@/components/PositionsTable";
import { TradeBar } from "@/components/TradeBar";
import { WatchlistPanel } from "@/components/WatchlistPanel";
import {
  addWatchlistTicker,
  executeTrade,
  fetchBootstrap,
  fetchPortfolioHistory,
  removeWatchlistTicker,
  sendChatMessage,
} from "@/lib/api";
import type {
  ChatMessage,
  ConnectionStatus,
  PortfolioSnapshot,
  PortfolioState,
  PricePoint,
  PriceUpdate,
  WatchlistItem,
} from "@/types/trading";

const MAX_TICK_HISTORY = 120;

const EMPTY_PORTFOLIO: PortfolioState = {
  cash_balance: 10000,
  positions_value: 0,
  total_value: 10000,
  total_unrealized_pnl: 0,
  total_unrealized_pnl_percent: 0,
  positions: [],
  recent_trades: [],
};

function revaluePortfolio(
  portfolio: PortfolioState,
  livePrices: Record<string, PriceUpdate>
): PortfolioState {
  if (portfolio.positions.length === 0) return portfolio;

  let positionsValue = 0;
  let totalCostBasis = 0;

  const updatedPositions = portfolio.positions.map((pos) => {
    const live = livePrices[pos.ticker];
    const currentPrice = live ? live.price : pos.current_price;
    const marketValue = Number((pos.quantity * currentPrice).toFixed(2));
    const costBasis = pos.quantity * pos.avg_cost;
    const unrealizedPnl = Number(
      (pos.quantity * (currentPrice - pos.avg_cost)).toFixed(2)
    );
    const unrealizedPnlPercent =
      pos.avg_cost > 0
        ? Number((((currentPrice - pos.avg_cost) / pos.avg_cost) * 100).toFixed(2))
        : 0;

    positionsValue += marketValue;
    totalCostBasis += costBasis;

    return {
      ...pos,
      current_price: currentPrice,
      market_value: marketValue,
      unrealized_pnl: unrealizedPnl,
      unrealized_pnl_percent: unrealizedPnlPercent,
    };
  });

  const totalValue = Number((portfolio.cash_balance + positionsValue).toFixed(2));
  const totalUnrealizedPnl = Number((positionsValue - totalCostBasis).toFixed(2));
  const totalUnrealizedPnlPercent =
    totalCostBasis > 0
      ? Number(((totalUnrealizedPnl / totalCostBasis) * 100).toFixed(2))
      : 0;

  const withWeights = updatedPositions.map((pos) => ({
    ...pos,
    weight:
      totalValue > 0 ? Number(((pos.market_value / totalValue) * 100).toFixed(2)) : 0,
  }));

  return {
    ...portfolio,
    positions_value: Number(positionsValue.toFixed(2)),
    total_value: totalValue,
    total_unrealized_pnl: totalUnrealizedPnl,
    total_unrealized_pnl_percent: totalUnrealizedPnlPercent,
    positions: withWeights,
  };
}

export default function TradingWorkstationPage() {
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioState>(EMPTY_PORTFOLIO);
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [livePrices, setLivePrices] = useState<Record<string, PriceUpdate>>({});
  const [priceHistory, setPriceHistory] = useState<Record<string, PricePoint[]>>({});
  const [selectedTicker, setSelectedTicker] = useState<string>("AAPL");
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("reconnecting");
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [compactMode, setCompactMode] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [tapeEvents, setTapeEvents] = useState<MarketTapeEvent[]>([]);

  const loadInitialData = useCallback(async () => {
    try {
      const data = await fetchBootstrap();
      const wl = data.watchlist;
      setWatchlist(wl);
      setPortfolio(data.portfolio);
      setSnapshots(data.snapshots);
      setChatMessages(data.messages);

      if (wl.length > 0) {
        setSelectedTicker((curr) =>
          wl.some((w) => w.ticker === curr) ? curr : wl[0].ticker
        );
        const seedHistory: Record<string, PricePoint[]> = {};
        const seedLive: Record<string, PriceUpdate> = {};
        for (const item of wl) {
          if (item.price !== null) {
            const ts = item.timestamp ?? Date.now() / 1000;
            seedHistory[item.ticker] = [{ time: ts, value: item.price }];
            seedLive[item.ticker] = {
              ticker: item.ticker,
              price: item.price,
              previous_price: item.previous_price ?? item.price,
              timestamp: ts,
              change: item.change,
              change_percent: item.change_percent,
              direction: item.direction,
            };
          }
        }
        setPriceHistory((prev) => ({ ...seedHistory, ...prev }));
        setLivePrices((prev) => ({ ...seedLive, ...prev }));
      }
    } catch {
      // Initial fetch error leaves defaults visible; SSE/user actions remain usable
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Periodically refresh portfolio snapshots for the P&L chart
  useEffect(() => {
    const timer = setInterval(() => {
      void fetchPortfolioHistory()
        .then(setSnapshots)
        .catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Connect to SSE live price stream
  useEffect(() => {
    if (typeof EventSource === "undefined") {
      setConnectionStatus("disconnected");
      return;
    }

    const es = new EventSource("/api/stream/prices");

    es.onopen = () => {
      setConnectionStatus("connected");
    };

    es.onmessage = (event) => {
      setConnectionStatus("connected");
      try {
        const updates = JSON.parse(event.data) as Record<string, PriceUpdate>;
        setLivePrices(updates);
        setPriceHistory((prev) => {
          const next: Record<string, PricePoint[]> = { ...prev };
          for (const [ticker, upd] of Object.entries(updates)) {
            const existing = next[ticker] ?? [];
            const last = existing[existing.length - 1];
            if (!last || last.time !== upd.timestamp || last.value !== upd.price) {
              const appended = [...existing, { time: upd.timestamp, value: upd.price }];
              next[ticker] =
                appended.length > MAX_TICK_HISTORY
                  ? appended.slice(appended.length - MAX_TICK_HISTORY)
                  : appended;
            }
          }
          return next;
        });

        setWatchlist((prev) =>
          prev.map((item) => {
            const upd = updates[item.ticker];
            if (!upd) return item;
            return {
              ...item,
              price: upd.price,
              previous_price: upd.previous_price,
              change: upd.change,
              change_percent: upd.change_percent,
              direction: upd.direction,
              timestamp: upd.timestamp,
            };
          })
        );

        const notable = Object.values(updates).filter(
          (u) => Math.abs(u.change_percent) >= 0.25
        );
        if (notable.length > 0) {
          const tsLabel = new Date().toLocaleTimeString();
          setTapeEvents((prev) => {
            const nextEvents: MarketTapeEvent[] = notable.map((u) => ({
              id: `${u.ticker}-${u.timestamp}-${Math.random().toString(36).slice(2, 6)}`,
              ticker: u.ticker,
              kind: u.change_percent >= 0 ? "surge" : "drop",
              message: `Moved ${u.change_percent >= 0 ? "+" : ""}${u.change_percent.toFixed(2)}% to $${u.price.toFixed(2)}`,
              timestamp: tsLabel,
            }));
            return [...nextEvents, ...prev].slice(0, 40);
          });
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        setConnectionStatus("disconnected");
      } else {
        setConnectionStatus("reconnecting");
      }
    };

    return () => {
      es.close();
      setConnectionStatus("disconnected");
    };
  }, []);

  const livePortfolio = useMemo(
    () => revaluePortfolio(portfolio, livePrices),
    [portfolio, livePrices]
  );

  const handleAddTicker = useCallback(async (ticker: string) => {
    const added = await addWatchlistTicker(ticker);
    setWatchlist((prev) => {
      if (prev.some((w) => w.ticker === added.ticker)) return prev;
      return [...prev, added];
    });
    setSelectedTicker(added.ticker);
    if (added.price !== null) {
      const ts = added.timestamp ?? Date.now() / 1000;
      setPriceHistory((prev) => ({
        ...prev,
        [added.ticker]: prev[added.ticker] ?? [{ time: ts, value: added.price! }],
      }));
    }
  }, []);

  const handleRemoveTicker = useCallback(async (ticker: string) => {
    await removeWatchlistTicker(ticker);
    setWatchlist((prev) => {
      const filtered = prev.filter((w) => w.ticker !== ticker);
      setSelectedTicker((curr) =>
        curr === ticker ? filtered[0]?.ticker ?? "AAPL" : curr
      );
      return filtered;
    });
  }, []);

  const handleTrade = useCallback(
    async (ticker: string, side: "buy" | "sell", quantity: number) => {
      const result = await executeTrade(ticker, side, quantity);
      setPortfolio(result.portfolio);
      if (result.snapshot) {
        setSnapshots((prev) => [...prev, result.snapshot!]);
      }
      setTapeEvents((prev) => {
        const nextEvent: MarketTapeEvent = {
          id: `trade-${Date.now()}-${ticker}`,
          ticker,
          kind: "trade",
          message: `Executed ${side.toUpperCase()} ${quantity} sh @ $${result.trade.price.toFixed(2)}`,
          timestamp: new Date().toLocaleTimeString(),
        };
        return [nextEvent, ...prev].slice(0, 40);
      });
    },
    []
  );

  const handleSendChat = useCallback(async (message: string) => {
    setChatLoading(true);
    setChatError(null);
    const optimisticUserMsg: ChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content: message,
      actions: null,
      created_at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const resp = await sendChatMessage(message);
      setChatMessages((prev) => [
        ...prev,
        {
          id: resp.id,
          role: "assistant",
          content: resp.content,
          actions: resp.actions,
          created_at: resp.created_at,
        },
      ]);
      setPortfolio(resp.portfolio);
      setWatchlist(resp.watchlist);
      if (resp.snapshots) {
        setSnapshots(resp.snapshots);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to reach AI copilot");
    } finally {
      setChatLoading(false);
    }
  }, []);

  const selectedPriceUpdate = livePrices[selectedTicker] ?? null;
  const selectedPoints = priceHistory[selectedTicker] ?? [];
  const heldPosition = livePortfolio.positions.find(
    (p) => p.ticker === selectedTicker
  );

  return (
    <div className="flex min-h-screen flex-col bg-transparent text-[#e6edf3]">
      <HeaderBar
        totalValue={livePortfolio.total_value}
        cashBalance={livePortfolio.cash_balance}
        positionsValue={livePortfolio.positions_value}
        unrealizedPnl={livePortfolio.total_unrealized_pnl}
        unrealizedPnlPercent={livePortfolio.total_unrealized_pnl_percent}
        connectionStatus={connectionStatus}
        isChatOpen={isChatOpen}
        onToggleChat={() => setIsChatOpen((o) => !o)}
        watchlist={watchlist}
        selectedTicker={selectedTicker}
        onSelectTicker={setSelectedTicker}
        compactMode={compactMode}
        onToggleCompactMode={() => setCompactMode((c) => !c)}
      />

      <main className="flex flex-1 flex-col gap-2 p-2 lg:grid lg:grid-cols-12">
        {initialLoading && watchlist.length === 0 && (
          <div className="col-span-12 flex items-center justify-between rounded border border-[#1f293b] bg-[#0f1520] px-3 py-1.5 font-mono text-[11px] text-[#8b949e]">
            <span>Hydrating market watch, portfolio &amp; live feed...</span>
            <span className="h-2 w-2 animate-ping rounded-full bg-[#209dd7]" />
          </div>
        )}
        {/* Left: Watchlist */}
        <div className="lg:col-span-3 xl:col-span-3">
          <WatchlistPanel
            items={watchlist}
            selectedTicker={selectedTicker}
            priceHistory={priceHistory}
            onSelectTicker={setSelectedTicker}
            onAddTicker={handleAddTicker}
            onRemoveTicker={handleRemoveTicker}
            onQuickBuy={(ticker) => handleTrade(ticker, "buy", 1)}
          />
        </div>

        {/* Center: Main Chart, Trade Bar, Heatmap + P&L Chart, Positions Table */}
        <div
          className={`flex flex-col gap-2.5 ${
            isChatOpen ? "lg:col-span-6 xl:col-span-6" : "lg:col-span-9 xl:col-span-9"
          }`}
        >
          <MarketPulseBar
            watchlist={watchlist}
            priceHistory={priceHistory}
            portfolio={livePortfolio}
            onSelectTicker={setSelectedTicker}
          />

          <MainTickerChart
            ticker={selectedTicker}
            latestUpdate={selectedPriceUpdate}
            points={selectedPoints}
            position={heldPosition ?? null}
          />

          <TradeBar
            selectedTicker={selectedTicker}
            currentPrice={selectedPriceUpdate?.price ?? null}
            cashBalance={livePortfolio.cash_balance}
            heldQuantity={heldPosition?.quantity ?? 0}
            onTrade={handleTrade}
          />

          {!compactMode && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <PortfolioHeatmap
                positions={livePortfolio.positions}
                selectedTicker={selectedTicker}
                onSelectTicker={setSelectedTicker}
              />
              <PortfolioPnlChart
                snapshots={snapshots}
                currentTotalValue={livePortfolio.total_value}
              />
            </div>
          )}

          <PositionsTable
            positions={livePortfolio.positions}
            recentTrades={livePortfolio.recent_trades}
            portfolio={livePortfolio}
            tapeEvents={tapeEvents}
            selectedTicker={selectedTicker}
            onSelectTicker={setSelectedTicker}
            onQuickTrade={handleTrade}
          />
        </div>

        {/* Right: AI Copilot Sidebar */}
        {isChatOpen && (
          <div className="h-[520px] lg:col-span-3 lg:h-auto xl:col-span-3">
            <AiChatPanel
              messages={chatMessages}
              loading={chatLoading}
              error={chatError}
              selectedTicker={selectedTicker}
              onSendMessage={handleSendChat}
            />
          </div>
        )}
      </main>
    </div>
  );
}
