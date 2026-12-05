import { describe, expect, it } from "vitest";
import { coinTrendNow, coinTrendWants } from "../src/coinTrend.js";
import type { DailyBar } from "../src/tape.js";

/** Daily bars from Monday 2024-01-01, one close per day. */
function daily(closes: number[]): DailyBar[] {
  const start = Date.UTC(2024, 0, 1);
  return closes.map((c, k) => [new Date(start + k * 86_400_000).toISOString().slice(0, 10), c, c, c, c, 0]);
}

// 300 days rising, then 200 falling.
const closes = [...Array.from({ length: 300 }, (_, k) => 100 + k), ...Array.from({ length: 200 }, (_, k) => 399 - 2 * k)];
const bars = daily(closes);

describe("coin trend rules", () => {
  it("needs 200 days for the daily rule and 20 Sundays for the weekly one", () => {
    const d = coinTrendWants(bars, "sma200");
    expect(d[198]).toBeNull();
    expect(d[199]).toBe(true); // a rising line closes above its own average
    expect(d[250]).toBe(true);
    const w = coinTrendWants(bars, "wk20");
    const firstSunday = bars.findIndex((b) => new Date(`${b[0]}T00:00:00Z`).getUTCDay() === 0);
    expect(w[firstSunday + 7 * 18]).toBeNull();
    expect(w[firstSunday + 7 * 19]).toBe(true);
  });

  it("goes out after the fall and says since when", () => {
    const now = coinTrendNow(bars, "sma200");
    expect(now?.in).toBe(false);
    const wants = coinTrendWants(bars, "sma200");
    const flip = wants.findIndex((w, i) => i > 300 && w === false);
    expect(now?.since).toBe(bars[flip]![0]);
  });

  it("dates the weekly rule from the Sunday close that set it", () => {
    const now = coinTrendNow(bars, "wk20")!;
    expect(now.in).toBe(false);
    expect(new Date(`${now.since}T00:00:00Z`).getUTCDay()).toBe(0);
  });

  it("never uses later prices: a prefix gives the same decisions", () => {
    for (const rule of ["sma200", "wk20"] as const) {
      const full = coinTrendWants(bars, rule);
      for (const n of [210, 333, 420]) {
        expect(coinTrendWants(bars.slice(0, n), rule)).toEqual(full.slice(0, n));
      }
    }
  });
});
