import { describe, expect, it } from "vitest";
import { filledBars, rsi, rsiSeries, type DailyBar } from "../src/tape.js";
import { finishedBars } from "../src/session.js";
import { longCandleRead, weeklyCandles } from "../src/longCandle.js";
import { swingRuleHistory } from "../src/swingRule.js";

/** Weekdays from a Monday, one bar per close. */
function weekdayBars(closes: number[], start = "2024-01-01"): DailyBar[] {
  const day = new Date(`${start}T00:00:00Z`);
  const out: DailyBar[] = [];
  for (const c of closes) {
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
    out.push([day.toISOString().slice(0, 10), c, c * 1.01, c * 0.99, c, 1000]);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

describe("days with a close but no high or low", () => {
  it("fills them from the open and close instead of zero", () => {
    const bars = filledBars([["2024-01-02", Number.NaN, 0, Number.NaN, 10, Number.NaN]]);
    expect(bars[0]).toEqual(["2024-01-02", 10, 10, 10, 10, 0]);
  });

  it("keeps the day in its weekly candle", () => {
    const bars = weekdayBars([10, 11, 12, 13, 14]);
    bars[4] = [bars[4]![0], 14, Number.NaN, Number.NaN, 14, 0];
    const [week] = weeklyCandles(bars);
    expect(week!.c).toBe(14);
    expect(week!.l).toBeGreaterThan(0);
  });
});

describe("RSI on a flat stretch", () => {
  it("reads 50, not 100", () => {
    const flat = Array.from({ length: 30 }, () => 10);
    expect(rsi(flat)).toBe(50);
    expect(rsiSeries(flat).at(-1)).toBe(50);
  });

  it("still reads 100 with gains and no losses", () => {
    expect(rsi(Array.from({ length: 30 }, (_, i) => 10 + i))).toBe(100);
  });
});

describe("finished sessions only", () => {
  const bars = weekdayBars([10, 11, 12], "2026-11-23"); // Mon 23 – Wed 25 Nov
  it("drops today's bar while a US market is still open", () => {
    const midday = new Date("2026-11-25T17:00:00Z"); // 12:00 New York
    expect(finishedBars("TSLA", bars, midday)).toHaveLength(2);
  });
  it("keeps it once the market has closed", () => {
    const evening = new Date("2026-11-25T22:00:00Z"); // 17:00 New York
    expect(finishedBars("TSLA", bars, evening)).toHaveLength(3);
  });
  it("uses London hours for a London share", () => {
    expect(finishedBars("OCDO.L", bars, new Date("2026-11-25T16:00:00Z"))).toHaveLength(2);
    expect(finishedBars("OCDO.L", bars, new Date("2026-11-25T17:30:00Z"))).toHaveLength(3);
  });
  it("leaves an earlier day alone", () => {
    expect(finishedBars("TSLA", bars, new Date("2026-11-26T15:00:00Z"))).toHaveLength(3);
  });
});

describe("finished weeks only", () => {
  it("reads the last full week on a Wednesday", () => {
    const closes = Array.from({ length: 60 * 5 }, (_, i) => 100 + i * 0.1);
    const fullWeeks = weekdayBars(closes);
    const midWeek = [...fullWeeks, ...weekdayBars([200, 210, 220], "2025-10-06")];
    // The extra Mon–Wed must not count as a week.
    expect(longCandleRead(midWeek)?.weeks).toBe(longCandleRead(fullWeeks)?.weeks);
  });
});

describe("swing rule test uses the live trigger", () => {
  /** Rises to push RSI over 70, then falls back. */
  const path = [
    ...Array.from({ length: 30 }, (_, i) => 100 + (i % 2 === 0 ? 1 : -1)),
    ...Array.from({ length: 12 }, (_, i) => 101 + (i + 1) * 3),
    ...Array.from({ length: 30 }, (_, i) => 137 - (i + 1) * 2),
  ];
  const bars = weekdayBars(path);
  const rule = { sellRsi: 70, backRsi: 50, maxDays: 60 };

  it("sells at the next open after two closes over the line", () => {
    const [trade] = swingRuleHistory(bars, rule, 0);
    expect(trade).toBeDefined();
    const rsiLine = rsiSeries(bars.map((b) => b[4]));
    const sellIndex = bars.findIndex((b) => b[0] === trade!.sellDay);
    expect(rsiLine[sellIndex - 1]!).toBeGreaterThanOrEqual(70);
    expect(rsiLine[sellIndex - 2]!).toBeGreaterThanOrEqual(70);
    expect(trade!.sellPrice).toBe(bars[sellIndex]![1]);
  });

  it("never fires on a single close over the line", () => {
    const spike = weekdayBars([
      ...Array.from({ length: 30 }, (_, i) => 100 + (i % 2 === 0 ? 0.5 : -0.5)),
      115,
      100,
      ...Array.from({ length: 20 }, (_, i) => 100 + (i % 2 === 0 ? 0.5 : -0.5)),
    ]);
    const rsiLine = rsiSeries(spike.map((b) => b[4]));
    expect(rsiLine[30]!).toBeGreaterThanOrEqual(70);
    expect(rsiLine[31]!).toBeLessThan(70);
    expect(swingRuleHistory(spike, rule, 0)).toHaveLength(0);
  });
});
