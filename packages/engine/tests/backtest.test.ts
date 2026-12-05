import { describe, expect, it } from "vitest";
import { backtestRsiSwing } from "../src/backtest.js";
import type { DailyBar } from "../src/tape.js";

/** Synthetic oscillating closes so RSI crosses sell/buy thresholds. */
function oscillatingBars(n = 260): DailyBar[] {
  const bars: DailyBar[] = [];
  let px = 100;
  const start = Date.UTC(2023, 0, 2);
  for (let i = 0; i < n; i++) {
    const t = new Date(start + i * 86_400_000);
    if (t.getUTCDay() === 0 || t.getUTCDay() === 6) continue;
    const day = t.toISOString().slice(0, 10);
    const wave = Math.sin(i / 9) * 4.5;
    px = Math.max(20, px + wave);
    bars.push([day, px, px + 1, px - 1, px, 1000]);
  }
  return bars;
}

describe("backtestRsiSwing", () => {
  it("runs without throwing and returns a share delta on oscillating tape", () => {
    const bars = oscillatingBars();
    const result = backtestRsiSwing({
      symbol: "TSLA",
      bars,
      sellRsi: 65,
      buyRsi: 40,
      slicePct: 0.25,
      startShares: 100,
    });
    expect(result.symbol).toBe("TSLA");
    expect(result.barCount).toBe(bars.length);
    expect(result.startShares).toBe(100);
    expect(Number.isFinite(result.endShares)).toBe(true);
    expect(result.trades.length).toBeGreaterThan(0);
    expect(result.roundTrips).toBeGreaterThan(0);
    expect(result.hitRate).not.toBeNull();
  });

  it("stays flat when sell threshold is unreachable", () => {
    const bars = oscillatingBars(120);
    const result = backtestRsiSwing({
      symbol: "FLAT",
      bars,
      sellRsi: 101,
      buyRsi: 0,
      startShares: 50,
    });
    expect(result.trades).toHaveLength(0);
    expect(result.shareDelta).toBeCloseTo(0, 8);
    expect(result.endShares).toBeCloseTo(50, 8);
  });
});
