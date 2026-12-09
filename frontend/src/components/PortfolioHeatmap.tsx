"use client";

import React, { useState } from "react";
import { computeTreemapLayout } from "@/lib/treemap";
import type { Position } from "@/types/trading";

interface PortfolioHeatmapProps {
  positions: Position[];
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
}

function getTileColors(pnlPercent: number): { bg: string; border: string } {
  if (pnlPercent > 3) {
    return { bg: "rgba(22, 163, 74, 0.72)", border: "rgba(74, 222, 128, 0.55)" };
  }
  if (pnlPercent > 0) {
    return { bg: "rgba(21, 128, 61, 0.52)", border: "rgba(34, 197, 94, 0.4)" };
  }
  if (pnlPercent < -3) {
    return { bg: "rgba(220, 38, 38, 0.72)", border: "rgba(248, 113, 113, 0.55)" };
  }
  if (pnlPercent < 0) {
    return { bg: "rgba(185, 28, 28, 0.52)", border: "rgba(239, 68, 68, 0.4)" };
  }
  return { bg: "rgba(48, 58, 76, 0.6)", border: "rgba(100, 116, 139, 0.4)" };
}

export function PortfolioHeatmap({
  positions,
  selectedTicker,
  onSelectTicker,
}: PortfolioHeatmapProps) {
  const [hoveredTicker, setHoveredTicker] = useState<string | null>(null);
  const [metricMode, setMetricMode] = useState<"pct" | "usd">("pct");
  const rects = computeTreemapLayout(positions);
  const hoveredPos = positions.find((p) => p.ticker === hoveredTicker) ?? null;

  return (
    <section
      data-testid="portfolio-heatmap"
      className="terminal-panel flex h-full flex-col overflow-hidden"
    >
      <div className="terminal-header flex items-center justify-between px-3 py-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#e6edf3]">
          Allocation Heatmap
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMetricMode((m) => (m === "pct" ? "usd" : "pct"))}
            className="rounded border border-[#1f293b] bg-[#090d14] px-1.5 py-0.5 font-mono text-[10px] text-[#8b949e] hover:border-[#209dd7] hover:text-[#e6edf3]"
          >
            {metricMode === "pct" ? "SHOW: %" : "SHOW: $"}
          </button>
        </div>
      </div>

      <div className="relative min-h-[190px] flex-1 p-2">
        {rects.length === 0 ? (
          <div className="flex h-full min-h-[170px] items-center justify-center rounded border border-dashed border-[#1f293b] text-xs text-[#8b949e]">
            Execute a trade to render position allocation &amp; P&amp;L heatmap
          </div>
        ) : (
          <div className="relative h-full min-h-[174px] w-full">
            {rects.map(({ position, x, y, w, h }) => {
              const colors = getTileColors(position.unrealized_pnl_percent);
              const isSelected = position.ticker === selectedTicker;
              const positive = position.unrealized_pnl >= 0;

              return (
                <button
                  key={position.ticker}
                  type="button"
                  data-testid={`heatmap-tile-${position.ticker}`}
                  onClick={() => onSelectTicker(position.ticker)}
                  onMouseEnter={() => setHoveredTicker(position.ticker)}
                  onMouseLeave={() => setHoveredTicker(null)}
                  style={{
                    left: `${x}%`,
                    top: `${y}%`,
                    width: `${w}%`,
                    height: `${h}%`,
                  }}
                  className="absolute p-0.5 text-left focus:outline-none"
                >
                  <div
                    style={{
                      backgroundColor: colors.bg,
                      borderColor: isSelected ? "#ecad0a" : colors.border,
                    }}
                    className={`flex h-full w-full flex-col justify-between overflow-hidden rounded border p-1.5 transition-all hover:brightness-110 ${
                      isSelected ? "ring-1 ring-[#ecad0a]" : ""
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-mono text-xs font-bold text-white">
                        {position.ticker}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-white/85">
                        {position.weight.toFixed(1)}%
                      </span>
                    </div>
                    <div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-white">
                        {metricMode === "pct"
                          ? `${positive ? "+" : ""}${position.unrealized_pnl_percent.toFixed(2)}%`
                          : `${positive ? "+" : ""}$${position.unrealized_pnl.toFixed(2)}`}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-white/80">
                        ${position.market_value.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {hoveredPos && (
        <div
          data-testid="heatmap-hover-bar"
          className="flex items-center justify-between border-t border-[#1f293b] bg-[#0b1018] px-3 py-1 font-mono-tabular text-[10px] text-[#8b949e]"
        >
          <span>
            <strong className="text-[#ecad0a]">{hoveredPos.ticker}</strong> ·{" "}
            {hoveredPos.quantity} sh @ ${hoveredPos.avg_cost.toFixed(2)}
          </span>
          <span
            className={
              hoveredPos.unrealized_pnl >= 0 ? "text-emerald-400" : "text-red-400"
            }
          >
            P&amp;L {hoveredPos.unrealized_pnl >= 0 ? "+" : ""}$
            {hoveredPos.unrealized_pnl.toFixed(2)} (
            {hoveredPos.unrealized_pnl_percent >= 0 ? "+" : ""}
            {hoveredPos.unrealized_pnl_percent.toFixed(2)}%)
          </span>
        </div>
      )}
    </section>
  );
}
