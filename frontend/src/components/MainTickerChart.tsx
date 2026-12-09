"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Position, PricePoint, PriceUpdate } from "@/types/trading";
import { getTickerMeta } from "@/lib/marketMeta";

interface MainTickerChartProps {
  ticker: string;
  latestUpdate: PriceUpdate | null;
  points: PricePoint[];
  position?: Position | null;
}

type TickWindow = 15 | 30 | 60 | "ALL";
type ChartStyle = "area" | "baseline";

function toMonotonicSeries(
  points: PricePoint[]
): Array<{ time: UTCTimestamp; value: number }> {
  const result: Array<{ time: UTCTimestamp; value: number }> = [];
  let prevTime = 0;
  for (const pt of points) {
    const baseSec = Math.floor(pt.time);
    const t = baseSec > prevTime ? baseSec : prevTime + 1;
    prevTime = t;
    result.push({ time: t as UTCTimestamp, value: pt.value });
  }
  return result;
}

export function MainTickerChart({
  ticker,
  latestUpdate,
  points,
  position = null,
}: MainTickerChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const baselineSeriesRef = useRef<ISeriesApi<"Baseline"> | null>(null);
  const lastRenderKeyRef = useRef<string>("");
  const lastCountRef = useRef<number>(0);
  const lastPlottedTimeRef = useRef<number>(0);

  const [tickWindow, setTickWindow] = useState<TickWindow>("ALL");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("area");
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);

  const visiblePoints = useMemo(() => {
    if (tickWindow === "ALL") return points;
    return points.slice(-tickWindow);
  }, [points, tickWindow]);

  const firstPrice =
    visiblePoints[0]?.value ?? latestUpdate?.previous_price ?? latestUpdate?.price ?? 0;
  const lastPrice =
    visiblePoints[visiblePoints.length - 1]?.value ?? latestUpdate?.price ?? 0;
  const displayPrice = hoverPrice ?? lastPrice;
  const sessionHigh =
    visiblePoints.length > 0 ? Math.max(...visiblePoints.map((p) => p.value)) : lastPrice;
  const sessionLow =
    visiblePoints.length > 0 ? Math.min(...visiblePoints.map((p) => p.value)) : lastPrice;
  const sessionChange = displayPrice - firstPrice;
  const sessionChangePct = firstPrice > 0 ? (sessionChange / firstPrice) * 100 : 0;
  const isPositive = sessionChange >= 0;
  const meta = getTickerMeta(ticker);
  const rangeSpan = sessionHigh - sessionLow;
  const rangePosPct =
    rangeSpan > 0
      ? Math.min(100, Math.max(0, ((lastPrice - sessionLow) / rangeSpan) * 100))
      : 50;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let chart: IChartApi | null = null;
    try {
      chart = createChart(container, {
        width: container.clientWidth || 600,
        height: container.clientHeight || 220,
        layout: {
          background: { type: ColorType.Solid, color: "#090d14" },
          textColor: "#8b949e",
          fontSize: 11,
        },
        grid: {
          vertLines: { color: "#141d2b" },
          horzLines: { color: "#141d2b" },
        },
        rightPriceScale: {
          borderColor: "#1f293b",
        },
        timeScale: {
          borderColor: "#1f293b",
          timeVisible: true,
          secondsVisible: true,
        },
        crosshair: {
          vertLine: { color: "#209dd7", labelBackgroundColor: "#209dd7" },
          horzLine: { color: "#209dd7", labelBackgroundColor: "#209dd7" },
        },
      });

      const areaSeries = chart.addAreaSeries({
        lineColor: "#209dd7",
        topColor: "rgba(32, 157, 215, 0.30)",
        bottomColor: "rgba(32, 157, 215, 0.02)",
        lineWidth: 2,
      });

      const baselineSeries = chart.addBaselineSeries({
        baseValue: { type: "price", price: firstPrice || 100 },
        topLineColor: "#22c55e",
        topFillColor1: "rgba(34, 197, 94, 0.28)",
        topFillColor2: "rgba(34, 197, 94, 0.02)",
        bottomLineColor: "#ef4444",
        bottomFillColor1: "rgba(239, 68, 68, 0.02)",
        bottomFillColor2: "rgba(239, 68, 68, 0.28)",
        lineWidth: 2,
        visible: false,
      });

      chart.subscribeCrosshairMove((param) => {
        if (!param.time) {
          setHoverPrice(null);
          return;
        }
        const activeSeries =
          areaSeriesRef.current?.options().visible !== false
            ? areaSeriesRef.current
            : baselineSeriesRef.current;
        if (!activeSeries) return;
        const point = param.seriesData.get(activeSeries) as { value?: number } | undefined;
        if (point && typeof point.value === "number") {
          setHoverPrice(point.value);
        } else {
          setHoverPrice(null);
        }
      });

      chartRef.current = chart;
      areaSeriesRef.current = areaSeries;
      baselineSeriesRef.current = baselineSeries;
    } catch {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (chartRef.current && width > 0 && height > 0) {
          chartRef.current.applyOptions({ width, height });
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
        areaSeriesRef.current = null;
        baselineSeriesRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const areaSeries = areaSeriesRef.current;
    const baselineSeries = baselineSeriesRef.current;
    const chart = chartRef.current;
    if (!areaSeries || !baselineSeries || !chart) return;

    const lineColor = isPositive ? "#22c55e" : "#ef4444";
    const topColor = isPositive
      ? "rgba(34, 197, 94, 0.28)"
      : "rgba(239, 68, 68, 0.28)";
    const bottomColor = isPositive
      ? "rgba(34, 197, 94, 0.02)"
      : "rgba(239, 68, 68, 0.02)";

    areaSeries.applyOptions({
      visible: chartStyle === "area",
      lineColor,
      topColor,
      bottomColor,
    });
    baselineSeries.applyOptions({
      visible: chartStyle === "baseline",
      baseValue: { type: "price", price: firstPrice || 100 },
    });

    const renderKey = `${ticker}|${chartStyle}|${tickWindow}`;
    const isIncrementalAppend =
      renderKey === lastRenderKeyRef.current &&
      tickWindow === "ALL" &&
      visiblePoints.length === lastCountRef.current + 1 &&
      lastCountRef.current > 0;

    if (isIncrementalAppend) {
      const latest = visiblePoints[visiblePoints.length - 1];
      const baseSec = Math.floor(latest.time);
      const t = (baseSec > lastPlottedTimeRef.current
        ? baseSec
        : lastPlottedTimeRef.current + 1) as UTCTimestamp;
      lastPlottedTimeRef.current = t;
      lastCountRef.current = visiblePoints.length;
      const point = { time: t, value: latest.value };
      areaSeries.update(point);
      baselineSeries.update(point);
      return;
    }

    const data = toMonotonicSeries(visiblePoints);
    lastRenderKeyRef.current = renderKey;
    lastCountRef.current = visiblePoints.length;
    lastPlottedTimeRef.current = data.length > 0 ? Number(data[data.length - 1].time) : 0;

    areaSeries.setData(data);
    baselineSeries.setData(data);
    if (data.length > 0) {
      chart.timeScale().fitContent();
    }
  }, [ticker, visiblePoints, isPositive, chartStyle, firstPrice]);

  return (
    <section
      data-testid="main-ticker-chart"
      className="terminal-panel flex flex-col overflow-hidden"
    >
      <div className="terminal-header flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-baseline gap-3">
          <span
            data-testid="selected-ticker-symbol"
            className="rounded border border-[#ecad0a]/40 bg-[#ecad0a]/10 px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-[#ecad0a]"
          >
            {ticker}
          </span>
          <span
            data-testid="selected-ticker-price"
            className="font-mono-tabular text-lg font-bold text-[#e6edf3]"
          >
            {displayPrice > 0 ? `$${displayPrice.toFixed(2)}` : "—"}
          </span>
          <span
            className={`font-mono-tabular text-xs font-semibold ${
              isPositive ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {sessionChange >= 0 ? "+" : ""}
            {sessionChange.toFixed(2)} ({sessionChangePct >= 0 ? "+" : ""}
            {sessionChangePct.toFixed(2)}%)
          </span>
          {hoverPrice !== null && (
            <span className="rounded bg-[#209dd7]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#79c0ff]">
              CURSOR
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-3 text-[11px] text-[#8b949e] sm:flex">
            <span>
              O{" "}
              <strong className="font-mono-tabular text-[#e6edf3]">
                {firstPrice > 0 ? `$${firstPrice.toFixed(2)}` : "—"}
              </strong>
            </span>
            <span>
              H{" "}
              <strong className="font-mono-tabular text-emerald-400">
                {sessionHigh > 0 ? `$${sessionHigh.toFixed(2)}` : "—"}
              </strong>
            </span>
            <span>
              L{" "}
              <strong className="font-mono-tabular text-red-400">
                {sessionLow > 0 ? `$${sessionLow.toFixed(2)}` : "—"}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1 border-l border-[#1f293b] pl-2.5">
            {(["area", "baseline"] as ChartStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setChartStyle(style)}
                data-testid={`chart-style-${style}`}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase transition-colors ${
                  chartStyle === style
                    ? "bg-[#ecad0a]/20 font-bold text-[#ecad0a]"
                    : "text-[#8b949e] hover:text-[#e6edf3]"
                }`}
              >
                {style === "area" ? "Area" : "Zero-Base"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border-l border-[#1f293b] pl-2.5">
            {([15, 30, 60, "ALL"] as TickWindow[]).map((win) => (
              <button
                key={String(win)}
                type="button"
                onClick={() => setTickWindow(win)}
                data-testid={`chart-window-${win}`}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                  tickWindow === win
                    ? "bg-[#209dd7]/20 font-bold text-[#209dd7]"
                    : "text-[#8b949e] hover:text-[#e6edf3]"
                }`}
              >
                {win === "ALL" ? "ALL" : `${win}T`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-2">
        <div
          ref={containerRef}
          className="h-[215px] w-full overflow-hidden rounded border border-[#1a2333] bg-[#090d14]"
        />
      </div>

      {/* Asset Context & Session Range Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#172030] bg-[#0b1018] px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#e6edf3]">{meta.name}</span>
          <span className="rounded border border-[#1f293b] bg-[#0f1520] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#8b949e]">
            {meta.sector}
          </span>
          <span className="rounded border border-[#1f293b] bg-[#0f1520] px-1.5 py-0.5 font-mono text-[9px] text-[#8b949e]">
            {meta.exchange} · β {meta.beta.toFixed(2)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="hidden items-center gap-2 sm:flex">
            <span className="font-mono text-[9px] uppercase text-[#6e7681]">Session Range</span>
            <span className="font-mono-tabular text-[10px] text-red-400">
              ${sessionLow > 0 ? sessionLow.toFixed(2) : "—"}
            </span>
            <div className="relative h-1.5 w-20 rounded-full bg-[#1f293b]">
              <div
                className="absolute top-1/2 h-2.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ecad0a]"
                style={{ left: `${rangePosPct}%` }}
              />
            </div>
            <span className="font-mono-tabular text-[10px] text-emerald-400">
              ${sessionHigh > 0 ? sessionHigh.toFixed(2) : "—"}
            </span>
          </div>

          {position ? (
            <span className="font-mono-tabular text-[10px]">
              Holding{" "}
              <strong className="text-[#e6edf3]">{position.quantity} sh</strong> @ $
              {position.avg_cost.toFixed(2)}{" "}
              <strong
                className={
                  position.unrealized_pnl >= 0 ? "text-emerald-400" : "text-red-400"
                }
              >
                ({position.unrealized_pnl >= 0 ? "+" : ""}$
                {position.unrealized_pnl.toFixed(2)})
              </strong>
            </span>
          ) : (
            <span className="font-mono text-[10px] text-[#6e7681]">No open position</span>
          )}
        </div>
      </div>
    </section>
  );
}
