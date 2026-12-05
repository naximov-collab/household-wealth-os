import { describe, expect, it } from "vitest";
import {
  evaluateSymbolAlertRules,
} from "../src/marketAlerts.js";
import type { DailyBar } from "../src/tape.js";

function bar(day: string, close: number, high = close + 1): DailyBar {
  return [day, close - 0.5, high, close - 1, close, 100];
}

/** Enough bars for RSI(14) and SMA windows in tests. */
function trendingBars(count: number, start = 100, step = 0.5): DailyBar[] {
  const out: DailyBar[] = [];
  for (let i = 0; i < count; i++) {
    const close = start + i * step;
    out.push(bar(`2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`, close));
  }
  return out;
}

describe("evaluateSymbolAlertRules", () => {
  it("fires rsi-below when RSI is weak", () => {
    const bars = trendingBars(260, 100, -0.4);
    const fired = evaluateSymbolAlertRules(bars, [
      {
        id: "r1",
        symbol: "TSLA",
        kind: "rsi-below",
        threshold: 35,
      },
    ]);
    expect(fired.length).toBe(1);
    expect(fired[0]?.kind).toBe("rsi-below");
  });

  it("does not fire when threshold is not met", () => {
    const bars = trendingBars(260, 100, 0.8);
    const fired = evaluateSymbolAlertRules(bars, [
      {
        id: "r1",
        symbol: "NVDA",
        kind: "rsi-below",
        threshold: 10,
      },
    ]);
    expect(fired.length).toBe(0);
  });
});
