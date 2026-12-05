import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DailyBar } from "../src/tape.js";
import { dailyRsiDivergence, divergenceSignalScore, rsiDivergenceFires } from "../src/dailyDivergence.js";

const intel = JSON.parse(
  readFileSync(new URL("./fixtures/intc-daily-2026-11-25.json", import.meta.url), "utf8"),
) as DailyBar[];

function series(closes: number[]): DailyBar[] {
  const day = new Date(Date.UTC(2025, 0, 1));
  return closes.map((c, i) => {
    day.setUTCDate(day.getUTCDate() + 1);
    const prev = closes[i - 1] ?? c;
    return [day.toISOString().slice(0, 10), prev, Math.max(prev, c) * 1.002, Math.min(prev, c) * 0.998, c, 1000];
  });
}

describe("daily RSI divergence", () => {
  it("finds Intel's November divergence: lower price low, higher RSI low", () => {
    const read = dailyRsiDivergence(intel);
    expect(read?.side).toBe("bullish");
    expect(read?.firedDay).toBe("2026-11-25");
    expect(read?.sessionsAgo).toBe(0);
    expect(read!.second.price).toBeLessThan(read!.first.price);
    expect(read!.second.rsi).toBeGreaterThanOrEqual(read!.first.rsi + 3);
    expect(read!.first.rsi).toBeLessThanOrEqual(30);
    expect(divergenceSignalScore(read!)).toBeGreaterThan(0.06);
  });

  it("only knows a swing three sessions after it, so nothing fires before 25 Nov", () => {
    const early = dailyRsiDivergence(intel.slice(0, -1));
    expect(early?.side === "bullish" && early.firedDay >= "2026-11-20").toBe(false);
  });

  it("drops a fire once it is more than five sessions old", () => {
    const later = intel.concat(
      Array.from({ length: 6 }, (_, i) => {
        const c = 55 + i;
        return [`2026-12-0${i + 1}`, c, c + 0.5, c - 0.5, c, 1000] as DailyBar;
      }),
    );
    expect(dailyRsiDivergence(later)).toBeNull();
  });

  it("stays silent on a steady fall with no RSI improvement", () => {
    const closes = Array.from({ length: 150 }, (_, i) => 100 * 0.995 ** i);
    expect(rsiDivergenceFires(series(closes), "bullish")).toHaveLength(0);
  });

  it("never ranks a bearish divergence on the Technical lens", () => {
    expect(
      divergenceSignalScore({
        side: "bearish",
        sessionsAgo: 0,
        first: { day: "2026-01-01", rsi: 80, price: 10 },
        second: { day: "2026-01-20", rsi: 70, price: 11 },
      }),
    ).toBe(0);
  });
});
