import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AiChatPanel } from "@/components/AiChatPanel";
import { HeaderBar } from "@/components/HeaderBar";
import { MarketPulseBar } from "@/components/MarketPulseBar";
import { PortfolioHeatmap } from "@/components/PortfolioHeatmap";
import { PositionsTable } from "@/components/PositionsTable";
import { TradeBar } from "@/components/TradeBar";
import { WatchlistPanel } from "@/components/WatchlistPanel";
import { computeTreemapLayout } from "@/lib/treemap";
import type { ChatMessage, Position, WatchlistItem } from "@/types/trading";

const SAMPLE_WATCHLIST: WatchlistItem[] = [
  {
    id: "1",
    ticker: "AAPL",
    added_at: "2026-01-01T00:00:00Z",
    price: 190.5,
    previous_price: 190.0,
    change: 0.5,
    change_percent: 0.26,
    direction: "up",
    timestamp: 1000,
  },
  {
    id: "2",
    ticker: "TSLA",
    added_at: "2026-01-01T00:00:00Z",
    price: 248.0,
    previous_price: 250.0,
    change: -2.0,
    change_percent: -0.8,
    direction: "down",
    timestamp: 1000,
  },
];

const SAMPLE_POSITIONS: Position[] = [
  {
    id: "p1",
    ticker: "AAPL",
    quantity: 10,
    avg_cost: 180,
    current_price: 190,
    market_value: 1900,
    unrealized_pnl: 100,
    unrealized_pnl_percent: 5.56,
    weight: 65,
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "p2",
    ticker: "TSLA",
    quantity: 4,
    avg_cost: 260,
    current_price: 250,
    market_value: 1000,
    unrealized_pnl: -40,
    unrealized_pnl_percent: -3.85,
    weight: 35,
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("HeaderBar", () => {
  it("renders portfolio total, cash balance, and connection status", () => {
    render(
      <HeaderBar
        totalValue={12345.67}
        cashBalance={5000.25}
        unrealizedPnl={345.67}
        unrealizedPnlPercent={2.88}
        connectionStatus="connected"
        isChatOpen={true}
        onToggleChat={vi.fn()}
      />
    );

    expect(screen.getByTestId("portfolio-total-value")).toHaveTextContent("$12,345.67");
    expect(screen.getByTestId("cash-balance")).toHaveTextContent("$5,000.25");
    expect(screen.getByTestId("connection-status")).toHaveTextContent("LIVE");
  });
});

describe("WatchlistPanel", () => {
  it("triggers price flash class on price change", () => {
    const { rerender } = render(
      <WatchlistPanel
        items={SAMPLE_WATCHLIST}
        selectedTicker="AAPL"
        priceHistory={{
          AAPL: [
            { time: 1, value: 190.0 },
            { time: 2, value: 190.5 },
          ],
        }}
        onSelectTicker={vi.fn()}
        onAddTicker={vi.fn()}
        onRemoveTicker={vi.fn()}
      />
    );

    const updatedItems: WatchlistItem[] = [
      { ...SAMPLE_WATCHLIST[0], price: 192.0, previous_price: 190.5, direction: "up" },
      { ...SAMPLE_WATCHLIST[1], price: 245.0, previous_price: 248.0, direction: "down" },
    ];

    rerender(
      <WatchlistPanel
        items={updatedItems}
        selectedTicker="AAPL"
        priceHistory={{}}
        onSelectTicker={vi.fn()}
        onAddTicker={vi.fn()}
        onRemoveTicker={vi.fn()}
      />
    );

    expect(screen.getByTestId("watchlist-row-AAPL").className).toContain("price-flash-up");
    expect(screen.getByTestId("watchlist-row-TSLA").className).toContain("price-flash-down");
  });

  it("supports adding and removing tickers", async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    const onRemove = vi.fn().mockResolvedValue(undefined);

    render(
      <WatchlistPanel
        items={SAMPLE_WATCHLIST}
        selectedTicker="AAPL"
        priceHistory={{}}
        onSelectTicker={vi.fn()}
        onAddTicker={onAdd}
        onRemoveTicker={onRemove}
      />
    );

    const input = screen.getByTestId("watchlist-add-input");
    fireEvent.change(input, { target: { value: "pypl" } });
    fireEvent.click(screen.getByTestId("watchlist-add-btn"));

    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("PYPL"));

    fireEvent.click(screen.getByTestId("watchlist-remove-TSLA"));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith("TSLA"));
  });
});

describe("PortfolioHeatmap and Treemap", () => {
  it("computes non-overlapping treemap covering 100% area", () => {
    const rects = computeTreemapLayout(SAMPLE_POSITIONS);
    expect(rects).toHaveLength(2);
    const totalArea = rects.reduce((acc, r) => acc + r.w * r.h, 0);
    expect(totalArea).toBeCloseTo(10000, 3);
  });

  it("renders clickable position tiles with P&L percentages", () => {
    const onSelect = vi.fn();
    render(
      <PortfolioHeatmap
        positions={SAMPLE_POSITIONS}
        selectedTicker="AAPL"
        onSelectTicker={onSelect}
      />
    );

    const aaplTile = screen.getByTestId("heatmap-tile-AAPL");
    expect(aaplTile).toHaveTextContent("+5.56%");
    fireEvent.click(screen.getByTestId("heatmap-tile-TSLA"));
    expect(onSelect).toHaveBeenCalledWith("TSLA");
  });
});

describe("PositionsTable", () => {
  it("renders open positions and P&L metrics", () => {
    render(
      <PositionsTable
        positions={SAMPLE_POSITIONS}
        recentTrades={[]}
        selectedTicker="AAPL"
        onSelectTicker={vi.fn()}
      />
    );

    expect(screen.getByTestId("position-row-AAPL")).toHaveTextContent("$1,900.00");
    expect(screen.getByTestId("position-row-TSLA")).toHaveTextContent("$-40.00");
  });
});

describe("AiChatPanel", () => {
  it("renders messages, inline executed actions, and loading indicator", async () => {
    const messages: ChatMessage[] = [
      {
        id: "m1",
        role: "user",
        content: "Buy 2 AAPL",
        actions: null,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "m2",
        role: "assistant",
        content: "Bought 2 AAPL shares.",
        actions: {
          trades: [
            {
              ticker: "AAPL",
              side: "buy",
              quantity: 2,
              price: 190,
              status: "executed",
            },
          ],
          watchlist_changes: [],
        },
        created_at: "2026-01-01T00:00:01Z",
      },
    ];

    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <AiChatPanel
        messages={messages}
        loading={true}
        error={null}
        onSendMessage={onSend}
      />
    );

    expect(screen.getByText("Bought 2 AAPL shares.")).toBeInTheDocument();
    expect(screen.getByTestId("chat-action-trade-AAPL")).toHaveTextContent("BUY 2 AAPL");
    expect(screen.getByTestId("chat-loading")).toBeInTheDocument();
  });
});

describe("Interactive Trading Controls", () => {
  it("WatchlistPanel filters tickers interactively", () => {
    render(
      <WatchlistPanel
        items={SAMPLE_WATCHLIST}
        selectedTicker="AAPL"
        priceHistory={{}}
        onSelectTicker={vi.fn()}
        onAddTicker={vi.fn()}
        onRemoveTicker={vi.fn()}
      />
    );

    fireEvent.change(screen.getByTestId("watchlist-filter-input"), {
      target: { value: "TSL" },
    });
    expect(screen.queryByTestId("watchlist-row-AAPL")).not.toBeInTheDocument();
    expect(screen.getByTestId("watchlist-row-TSLA")).toBeInTheDocument();
  });

  it("TradeBar computes quantity from % cash and sell position buttons", () => {
    render(
      <TradeBar
        selectedTicker="AAPL"
        currentPrice={100}
        cashBalance={1000}
        heldQuantity={8}
        onTrade={vi.fn().mockResolvedValue(undefined)}
      />
    );

    fireEvent.click(screen.getByTestId("trade-buy-pct-25%"));
    expect(screen.getByTestId("trade-qty-input")).toHaveValue(2.5);

    fireEvent.click(screen.getByTestId("trade-sell-pct-50%"));
    expect(screen.getByTestId("trade-qty-input")).toHaveValue(4);
  });

  it("PositionsTable supports one-click close action", async () => {
    const onQuickTrade = vi.fn().mockResolvedValue(undefined);
    render(
      <PositionsTable
        positions={SAMPLE_POSITIONS}
        recentTrades={[]}
        selectedTicker="AAPL"
        onSelectTicker={vi.fn()}
        onQuickTrade={onQuickTrade}
      />
    );

    fireEvent.click(screen.getByTestId("position-close-TSLA"));
    await waitFor(() => expect(onQuickTrade).toHaveBeenCalledWith("TSLA", "sell", 4));
  });

  it("PortfolioHeatmap displays hover details bar", () => {
    render(
      <PortfolioHeatmap
        positions={SAMPLE_POSITIONS}
        selectedTicker="AAPL"
        onSelectTicker={vi.fn()}
      />
    );

    fireEvent.mouseEnter(screen.getByTestId("heatmap-tile-AAPL"));
    expect(screen.getByTestId("heatmap-hover-bar")).toHaveTextContent("10 sh @ $180.00");
  });

  it("PositionsTable Risk & Metrics tab renders portfolio analytics", () => {
    render(
      <PositionsTable
        positions={SAMPLE_POSITIONS}
        recentTrades={[]}
        portfolio={{
          cash_balance: 7100,
          positions_value: 2900,
          total_value: 10000,
          total_unrealized_pnl: 60,
          total_unrealized_pnl_percent: 2.11,
          positions: SAMPLE_POSITIONS,
          recent_trades: [],
        }}
        selectedTicker="AAPL"
        onSelectTicker={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("tab-analytics-btn"));
    expect(screen.getByTestId("portfolio-analytics-grid")).toHaveTextContent("29.0%");
    expect(screen.getByTestId("portfolio-analytics-grid")).toHaveTextContent("50%");
  });

  it("MarketPulseBar displays breadth and clickable leader", () => {
    const onSelect = vi.fn();
    render(
      <MarketPulseBar
        watchlist={SAMPLE_WATCHLIST}
        priceHistory={{}}
        portfolio={{
          cash_balance: 7100,
          positions_value: 2900,
          total_value: 10000,
          total_unrealized_pnl: 60,
          total_unrealized_pnl_percent: 2.11,
          positions: SAMPLE_POSITIONS,
          recent_trades: [],
        }}
        onSelectTicker={onSelect}
      />
    );

    const pulse = screen.getByTestId("market-pulse-bar");
    expect(pulse).toHaveTextContent("Leader");
    expect(pulse).toHaveTextContent("AAPL");
  });
});
