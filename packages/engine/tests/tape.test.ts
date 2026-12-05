import { describe, expect, it } from "vitest";
import {
  rsi,
  sma,
  range52w,
  tapeStats,
  bollingerSeries,
  rsiSeries,
  type DailyBar,
} from "../src/tape.js";

/** Synthetic up-then-flat series so RSI and MAs are deterministic. */
function synthBars(n: number, start = 100): DailyBar[] {
  const out: DailyBar[] = [];
  let px = start;
  for (let i = 0; i < n; i++) {
    const day = `2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
    // Climb for 80 bars then oscillate gently.
    const delta = i < 80 ? 0.8 : Math.sin(i / 5) * 0.4;
    const o = px;
    px = Math.max(1, px + delta);
    const h = Math.max(o, px) + 0.2;
    const l = Math.min(o, px) - 0.2;
    out.push([day, o, h, l, px, 1000 + i]);
  }
  return out;
}

describe("tape indicators", () => {
  it("sma needs a full window", () => {
    expect(sma([1, 2, 3], 5)).toBeNull();
    expect(sma([1, 2, 3, 4, 5], 5)).toBe(3);
  });

  it("rsi is between 0 and 100 once the window fills", () => {
    const bars = synthBars(120);
    const closes = bars.map((b) => b[4]);
    const v = rsi(closes, 14);
    expect(v).not.toBeNull();
    expect(v!).toBeGreaterThan(0);
    expect(v!).toBeLessThanOrEqual(100);
  });

  it("range52w reports distance below the high", () => {
    const bars: DailyBar[] = [
      ["2024-01-02", 10, 12, 9, 11, 1],
      ["2024-01-03", 11, 15, 10, 14, 1],
      ["2024-01-04", 14, 14.5, 12, 12.5, 1],
    ];
    const r = range52w(bars)!;
    expect(r.high).toBe(15);
    expect(r.low).toBe(9);
    expect(r.pctBelowHigh).toBeCloseTo(((15 - 12.5) / 15) * 100, 5);
  });

  it("tapeStats bundles chips for a long series", () => {
    const s = tapeStats(synthBars(260))!;
    expect(s.rsi14).not.toBeNull();
    expect(s.range).not.toBeNull();
    expect(s.trend.ma50).not.toBeNull();
    expect(s.trend.ma200).not.toBeNull();
    expect(s.change1m).not.toBeNull();
  });

  it("bollingerSeries and rsiSeries align with closes", () => {
    const bars = synthBars(120);
    const closes = bars.map((b) => b[4]);
    const bb = bollingerSeries(closes, 20);
    const rs = rsiSeries(closes, 14);
    expect(bb.filter(Boolean).length).toBeGreaterThan(80);
    expect(rs.filter((v) => v != null).length).toBeGreaterThan(80);
    const lastBb = bb[bb.length - 1]!;
    expect(lastBb.upper).toBeGreaterThan(lastBb.middle);
    expect(lastBb.middle).toBeGreaterThan(lastBb.lower);
  });
});
