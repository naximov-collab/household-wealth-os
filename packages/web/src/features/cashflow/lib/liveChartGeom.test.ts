import { describe, expect, it } from "vitest";
import {
  evenXs,
  forwardPts,
  lerpNullable,
  plotSeries,
  resampleSeries,
  smoothLine,
  yDomain,
} from "@/features/cashflow/lib/liveChartGeom";

/** Control-point x from each cubic segment (C c1x c1y, c2x c2y, x y). */
function cubicControlXs(d: string): Array<{ lo: number; hi: number; c1: number; c2: number }> {
  const segs: Array<{ lo: number; hi: number; c1: number; c2: number }> = [];
  const re =
    /([ML])\s+(-?[\d.]+)\s+(-?[\d.]+)|C\s+(-?[\d.]+)\s+(-?[\d.]+),\s+(-?[\d.]+)\s+(-?[\d.]+),\s+(-?[\d.]+)\s+(-?[\d.]+)/g;
  let curX = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    if (m[1]) {
      curX = Number(m[2]);
      continue;
    }
    const c1 = Number(m[4]);
    const c2 = Number(m[6]);
    const x = Number(m[8]);
    segs.push({ lo: Math.min(curX, x), hi: Math.max(curX, x), c1, c2 });
    curX = x;
  }
  return segs;
}

function pathVertexXs(d: string): number[] {
  return [...d.matchAll(/(?:^| )[ML]\s+(-?[\d.]+)/g)].map((m) => Number(m[1]));
}

function pathEndX(d: string): number {
  const ends = [...d.matchAll(/,\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/g)];
  if (ends.length) return Number(ends[ends.length - 1][1]);
  const moves = pathVertexXs(d);
  return moves[moves.length - 1] ?? 0;
}

describe("calendar ribbon geometry", () => {
  it("smooths a sparse October-style month without x-backtracking", () => {
    const n = 31;
    const xs = evenXs(n, 38, 654);
    const forecast = Array.from({ length: n }, () => 0);
    forecast[0] = -1069;
    forecast[1] = -1611;
    forecast[16] = 5500;
    forecast[17] = -70;
    forecast[20] = -16;
    const pts = plotSeries(forecast, xs, (v) => 50 - v / 200);
    expect(pts.length).toBe(n);
    const d = smoothLine(pts);
    expect(d.includes(" C ")).toBe(true);
    for (const seg of cubicControlXs(d)) {
      expect(seg.c1).toBeGreaterThanOrEqual(seg.lo - 0.05);
      expect(seg.c1).toBeLessThanOrEqual(seg.hi + 0.05);
      expect(seg.c2).toBeGreaterThanOrEqual(seg.lo - 0.05);
      expect(seg.c2).toBeLessThanOrEqual(seg.hi + 0.05);
    }
    expect(pathVertexXs(d)[0]).toBeCloseTo(xs[0], 0);
    expect(pathEndX(d)).toBeCloseTo(xs[n - 1], 0);
  });

  it("does not let a gapped cubic reverse in x", () => {
    const pts = [
      { x: 40, y: 80 },
      { x: 60, y: 90 },
      { x: 400, y: 10 },
      { x: 420, y: 40 },
    ];
    const d = smoothLine(pts);
    for (const seg of cubicControlXs(d)) {
      expect(seg.c1).toBeGreaterThanOrEqual(seg.lo - 0.05);
      expect(seg.c1).toBeLessThanOrEqual(seg.hi + 0.05);
      expect(seg.c2).toBeGreaterThanOrEqual(seg.lo - 0.05);
      expect(seg.c2).toBeLessThanOrEqual(seg.hi + 0.05);
    }
  });

  it("drops backtracking and duplicate x", () => {
    expect(
      forwardPts([
        { x: 10, y: 1 },
        { x: 8, y: 2 },
        { x: 10, y: 3 },
        { x: 20, y: 4 },
      ]),
    ).toEqual([
      { x: 10, y: 3 },
      { x: 20, y: 4 },
    ]);
  });

  it("does not keep the old zoom’s value when the target slot is empty", () => {
    expect(lerpNullable(1200, null, 0.4)).toBeNull();
    expect(lerpNullable(1200, null, 1)).toBeNull();
  });

  it("does not force zero into a cash-stock domain", () => {
    const stock = yDomain([80_000, 90_000], { includeZero: false });
    expect(stock.y0).toBeGreaterThan(70_000);
    expect(stock.y1).toBeGreaterThan(90_000);
    const nets = yDomain([-200, 400]);
    expect(nets.y0).toBeLessThan(0);
    expect(nets.y1).toBeGreaterThan(0);
  });

  it("does not bleed historic samples across a forecast gap", () => {
    const samples = resampleSeries(
      [
        { historic: -100, forecast: null, forecastLo: null, forecastHi: null },
        { historic: null, forecast: 50, forecastLo: 40, forecastHi: 60 },
      ],
      5,
    );
    expect(samples[1].historic).toBeNull();
    expect(samples[1].forecast).toBeNull();
    expect(samples[3].historic).toBeNull();
    expect(samples[3].forecast).toBeNull();
  });
});
