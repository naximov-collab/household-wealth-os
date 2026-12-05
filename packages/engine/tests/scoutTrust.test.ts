import { describe, expect, it } from "vitest";
import {
  buildTapeSplit,
  describeTapeDisagreement,
  lensUsedLine,
  scoutTechnicalTips,
} from "../src/scoutTrust.js";
import { scoutFieldsFromBars } from "../src/scout.js";

describe("tape disagreement", () => {
  it("labels a different RSI between the holding chart and the Scout study row", () => {
    const split = buildTapeSplit(
      { rsi: 48, tapeReady: undefined, tapeUpdatedAt: null },
      { rsi: 61.2, lastDay: "2024-04-12" },
    );
    expect(split).not.toBeNull();
    const label = describeTapeDisagreement(split!);
    expect(label).toMatch(/Holding chart RSI 61/);
    expect(label).toMatch(/Ideas study row RSI 48/);
    expect(label).toMatch(/different series/);
    expect(label).not.toMatch(/buy/i);
  });

  it("labels when the overnight last day and the household bars are not the same day", () => {
    const split = buildTapeSplit(
      {
        rsi: 48.2,
        tapeReady: true,
        tapeUpdatedAt: "2026-09-10T21:20:00.000Z",
      },
      { rsi: 47.6, lastDay: "2026-09-11" },
    );
    expect(split).not.toBeNull();
    const label = describeTapeDisagreement(split!);
    expect(label).toMatch(/11 Sep 26/);
    expect(label).toMatch(/10 Sep 26/);
    expect(label).toMatch(/overnight Ideas prices/);
    expect(label).not.toMatch(/RSI/);
  });

  it("stays quiet when the rounded RSI and the day match", () => {
    expect(
      buildTapeSplit(
        {
          rsi: 48.2,
          tapeReady: true,
          tapeUpdatedAt: "2026-09-10T21:20:00.000Z",
        },
        { rsi: 47.6, lastDay: "2026-09-10" },
      ),
    ).toBeNull();
  });

  it("does not invent a disagreement when Scout has no tape", () => {
    expect(
      buildTapeSplit(
        { rsi: 50, tapeReady: false, tapeUpdatedAt: null },
        { rsi: 20, lastDay: "2026-09-10" },
      ),
    ).toBeNull();
    expect(
      describeTapeDisagreement({
        holdingRsi: null,
        scoutRsi: null,
        holdingDay: null,
        scoutDay: null,
      }),
    ).toBeNull();
  });
});

describe("lens used line", () => {
  it("says which lens scored and that quality came from the study seed, not the tape", () => {
    const line = lensUsedLine(["quality-growth"], {
      tapeReady: true,
      rsi: 48,
      quality: 0.7,
      growth: 0.6,
      fundamentalsSource: "seed",
    });
    expect(line).toMatch(/Quality growth/);
    expect(line).toMatch(/study seed/);
    expect(line).toMatch(/not the price history|Prices were not used/);
    expect(line).toMatch(/study rank/i);
    expect(line).not.toMatch(/buy signal/);
  });

  it("names SEC filings and the overnight tape when those lenses are on", () => {
    const line = lensUsedLine(["quality-growth", "momentum"], {
      tapeReady: true,
      rsi: 58,
      quality: 0.8,
      growth: 0.7,
      fundamentalsSource: "frames",
    });
    expect(line).toMatch(/Quality growth/);
    expect(line).toMatch(/Momentum/);
    expect(line).toMatch(/SEC filings/);
    expect(line).toMatch(/turnover/i);
    expect(line).toMatch(/overnight prices/);
  });

  it("does not cite SEC filings or a study seed when quality and growth were not measured", () => {
    const line = lensUsedLine(["quality-growth", "fallen-angel"], {
      tapeReady: true,
      rsi: 32,
      quality: null,
      growth: null,
    });
    expect(line).not.toMatch(/SEC filings/);
    expect(line).not.toMatch(/study seed/);
    expect(line).toMatch(/overnight prices/);
    expect(line).toMatch(/study rank/i);
  });

  it("does not claim the tape was used when marks are missing", () => {
    const line = lensUsedLine(["fallen-angel"], {
      tapeReady: false,
      rsi: null,
      fundamentalsSource: "seed",
    });
    expect(line).toMatch(/prices not used/i);
    expect(line).not.toMatch(/overnight prices for RSI/);
  });
});

describe("technical tips from marks already known", () => {
  it("names an RSI zone only from a real tape RSI", () => {
    const tips = scoutTechnicalTips({
      rsi: 28,
      tapeReady: true,
      fundValScore: null,
    });
    expect(tips.some((t) => /RSI 28/.test(t) && /washed-out/.test(t))).toBe(true);
    expect(
      scoutTechnicalTips({ rsi: 50, tapeReady: false, fundValScore: null }),
    ).toEqual([]);
  });

  it("states 50-day and 200-day only when the household chart computed them", () => {
    const tips = scoutTechnicalTips({
      rsi: 48,
      tapeReady: true,
      aboveMa50: true,
      aboveMa200: false,
      fundValScore: null,
    });
    expect(tips.some((t) => /50-day/.test(t) && /200-day/.test(t))).toBe(true);
    expect(tips.some((t) => /Household chart/.test(t))).toBe(true);
  });

  it("adds fund history, 13F, insider, and event only when those marks exist", () => {
    const tips = scoutTechnicalTips({
      rsi: 48,
      tapeReady: true,
      fundValScore: 0.68,
      smartMoneyWeight: 0.04,
      smartMoneyManagers: ["Berkshire"],
      insiderScore: 0.9,
      insiderCluster: true,
      insiderBuyerCount: 3,
      eventDaysUntil: 5,
      eventLabel: "Earnings",
    });
    expect(tips.some((t) => /own history/.test(t) && /68/.test(t))).toBe(true);
    expect(tips.join(" ")).not.toMatch(/\bNaN\b|undefined/);
  });

  it("does not invent a 50-day average from a short bar series", () => {
    const bars: import("../src/tape.js").DailyBar[] = [];
    for (let i = 0; i < 20; i++) {
      bars.push([`2026-08-${String(i + 1).padStart(2, "0")}`, 10, 11, 9, 10 + i, 1]);
    }
    const fields = scoutFieldsFromBars(bars);
    expect(fields?.above50).toBeNull();
    expect(fields?.above200).toBeNull();
    expect(fields?.lastDay).toBe("2026-08-20");
  });
});
