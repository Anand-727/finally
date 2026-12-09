import type { Position } from "@/types/trading";

export interface TreemapRect {
  position: Position;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Recursive binary space partitioning treemap layout in [0..100] percentage coordinates.
 * Splits along the longer axis so tiles stay well-proportioned regardless of container aspect ratio.
 */
export function computeTreemapLayout(positions: Position[]): TreemapRect[] {
  const positive = [...positions]
    .filter((p) => p.market_value > 0)
    .sort((a, b) => b.market_value - a.market_value);

  if (positive.length === 0) {
    return [];
  }

  const results: TreemapRect[] = [];

  function partition(
    items: Position[],
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    if (items.length === 0) return;
    if (items.length === 1) {
      results.push({ position: items[0], x, y, w, h });
      return;
    }

    const total = items.reduce((acc, p) => acc + p.market_value, 0);
    if (total <= 0) return;

    // Find split index closest to half the total market value
    let running = 0;
    let splitIdx = 1;
    let bestDiff = Infinity;
    for (let i = 0; i < items.length - 1; i++) {
      running += items[i].market_value;
      const diff = Math.abs(running - total / 2);
      if (diff < bestDiff) {
        bestDiff = diff;
        splitIdx = i + 1;
      }
    }

    const left = items.slice(0, splitIdx);
    const right = items.slice(splitIdx);
    const leftRatio = left.reduce((acc, p) => acc + p.market_value, 0) / total;

    if (w >= h) {
      const leftW = w * leftRatio;
      partition(left, x, y, leftW, h);
      partition(right, x + leftW, y, w - leftW, h);
    } else {
      const topH = h * leftRatio;
      partition(left, x, y, w, topH);
      partition(right, x, y + topH, w, h - topH);
    }
  }

  partition(positive, 0, 0, 100, 100);
  return results;
}
