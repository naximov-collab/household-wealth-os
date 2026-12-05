import { describe, expect, it } from "vitest";
import type { DailyBar } from "@investment-tracker/engine";
import { joinHistory, parseLongHistory, totalReturnSeries } from "@/features/markets/lib/longHistory";

const DAY = 86400;
const t0 = Date.UTC(2020, 0, 6) / 1000; // Monday 6 Jan 2020

describe("ten-year weekly history", () => {
  it("parses closes and dividends onto exchange days, dropping bad points", () => {
    const h = parseLongHistory({
      points: [
        [t0, 100],
        [t0 + 7 * DAY, 0],
        [t0 + 14 * DAY, 102],
      ],
      dividends: [[t0 + 10 * DAY, 1.5], [t0, -1]],
      gmtoffset: 0,
      currency: "GBP",
    });
    expect(h?.bars.map((b) => [b[0], b[4]])).toEqual([
      ["2020-01-06", 100],
      ["2020-01-20", 102],
    ]);
    expect(h?.dividends).toEqual([{ date: "2020-01-16", amount: 1.5 }]);
    expect(parseLongHistory({ points: [] })).toBeNull();
  });

  it("puts weekly bars before the daily tape and never overlaps it", () => {
    const long: DailyBar[] = [
      ["2020-01-06", 1, 1, 1, 1, 0],
      ["2021-11-01", 2, 2, 2, 2, 0],
      ["2022-01-03", 3, 3, 3, 3, 0],
    ];
    const daily: DailyBar[] = [["2021-11-29", 5, 5, 5, 5, 100]];
    expect(joinHistory(long, daily).map((b) => b[0])).toEqual(["2020-01-06", "2021-11-01", "2021-11-29"]);
    expect(joinHistory(undefined, daily)).toBe(daily);
    expect(joinHistory(long, undefined)).toBe(long);
  });

  it("reinvests dividends, so a flat price with a 2% payout ends 2% up", () => {
    const h = parseLongHistory({
      points: [
        [t0, 100],
        [t0 + 7 * DAY, 100],
        [t0 + 14 * DAY, 100],
      ],
      dividends: [[t0 + 9 * DAY, 2]],
      gmtoffset: 0,
    })!;
    const tr = totalReturnSeries(h);
    expect(tr[0]!.price).toBe(100);
    expect(tr[1]!.price).toBe(100);
    expect(tr[2]!.price).toBeCloseTo(102, 9);
  });
});
