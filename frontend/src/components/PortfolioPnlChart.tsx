"use client";

import React, { useEffect, useRef } from "react";
import {
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { PortfolioSnapshot } from "@/types/trading";

interface PortfolioPnlChartProps {
  snapshots: PortfolioSnapshot[];
  currentTotalValue: number;
}

export function PortfolioPnlChart({
  snapshots,
  currentTotalValue,
}: PortfolioPnlChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Area"> | null>(null);

  const baseline = snapshots[0]?.total_value ?? 10000;
  const pnlDiff = currentTotalValue - baseline;
  const isPositive = pnlDiff >= 0;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let chart: IChartApi | null = null;
    try {
      chart = createChart(container, {
        width: container.clientWidth || 400,
        height: container.clientHeight || 174,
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
          secondsVisible: false,
        },
      });

      const series = chart.addAreaSeries({
        lineColor: "#209dd7",
        topColor: "rgba(32, 157, 215, 0.3)",
        bottomColor: "rgba(32, 157, 215, 0.02)",
        lineWidth: 2,
      });

      chartRef.current = chart;
      seriesRef.current = series;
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
        seriesRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    series.applyOptions({
      lineColor: isPositive ? "#22c55e" : "#ef4444",
      topColor: isPositive ? "rgba(34, 197, 94, 0.28)" : "rgba(239, 68, 68, 0.28)",
      bottomColor: isPositive ? "rgba(34, 197, 94, 0.02)" : "rgba(239, 68, 68, 0.02)",
    });

    const data: Array<{ time: UTCTimestamp; value: number }> = [];
    let prevTime = 0;
    for (const snap of snapshots) {
      const parsed = Math.floor(Date.parse(snap.recorded_at) / 1000);
      const baseSec = Number.isFinite(parsed) && parsed > 0 ? parsed : Math.floor(Date.now() / 1000);
      const t = baseSec > prevTime ? baseSec : prevTime + 1;
      prevTime = t;
      data.push({ time: t as UTCTimestamp, value: snap.total_value });
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const liveTime = nowSec > prevTime ? nowSec : prevTime + 1;
    data.push({ time: liveTime as UTCTimestamp, value: currentTotalValue });

    series.setData(data);
    chart.timeScale().fitContent();
  }, [snapshots, currentTotalValue, isPositive]);

  return (
    <section
      data-testid="pnl-chart"
      className="terminal-panel flex h-full flex-col overflow-hidden"
    >
      <div className="terminal-header flex items-center justify-between px-3 py-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#e6edf3]">
          Equity Curve
        </h2>
        <span
          className={`font-mono-tabular text-xs font-semibold ${
            isPositive ? "text-emerald-400" : "text-red-400"
          }`}
        >
          {pnlDiff >= 0 ? "+" : ""}${pnlDiff.toFixed(2)}
        </span>
      </div>

      <div className="flex-1 p-2">
        <div
          ref={containerRef}
          className="h-full min-h-[174px] w-full overflow-hidden rounded border border-[#1a2333] bg-[#090d14]"
        />
      </div>
    </section>
  );
}
