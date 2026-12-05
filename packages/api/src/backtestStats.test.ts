import { describe, expect, it } from "vitest";
import {
  barIndexOnOrBefore,
  benchmarkFor,
  benchmarkReturn,
  cohortStats,
  evidenceOpens,
  roundTripCost,
  totalReturn,
} from "../../../scripts/lib/backtest-stats.mjs";

type Bar = [string, number, number, number, number, number];
const bar = (day: string, close: number): Bar => [day, close, close, close, close, 1];

describe("returns", () => {
  const bars = [bar("2024-01-02", 100), bar("2024-06-03", 105), bar("2025-01-02", 110)];
  const dividends = [
    { date: "2024-01-02", amount: 9 }, // on the start day: already priced in, not counted
    { date: "2024-03-15", amount: 2 },
    { date: "2024-09-15", amount: 2 },
  ];

  it("adds dividends paid after the start to the price change", () => {
    expect(totalReturn(bars, dividends, 0, 2)).toBeCloseTo(0.14, 10);
  });

  it("measures the index over the same dates, even when its bars differ", () => {
    const bench = { bars: [bar("2023-12-29", 50), bar("2024-12-31", 55)], dividends: [] };
    expect(barIndexOnOrBefore(bench.bars, "2024-01-02")).toBe(0);
    expect(benchmarkReturn(bench, "2024-01-02", "2025-01-02")).toBeCloseTo(0.1, 10);
  });

  it("picks the market's index fund and HL costs", () => {
    expect(benchmarkFor("TSLA")).toBe("SPY");
    expect(benchmarkFor("ULVR.L")).toBe("ISF.L");
    expect(benchmarkFor("WKL.AS")).toBe("EXSA.DE");
    expect(roundTripCost("ULVR.L")).toBe(0.01);
    expect(roundTripCost("TSLA")).toBe(0.015);
  });
});

function samples(perYear: Record<string, number[]>) {
  return Object.entries(perYear).flatMap(([cohort, xs]) => xs.map((x) => ({ cohort, x })));
}

describe("evidence across years", () => {
  it("opens on a steady edge every year", () => {
    const steady = samples({
      "2018": Array(8).fill(0.05),
      "2019": Array(8).fill(0.04),
      "2020": Array(8).fill(0.06),
      "2021": Array(8).fill(0.05),
      "2022": Array(8).fill(0.03),
      "2023": Array(8).fill(0.05),
    });
    const stats = cohortStats(steady);
    expect(stats.n).toBe(48);
    expect(stats.t).toBeGreaterThan(2);
    expect(evidenceOpens(stats, "above")).toBe(true);
    expect(evidenceOpens(stats, "below")).toBe(false);
  });

  it("stays closed when one great year carries a thousand samples", () => {
    // Many fires, all in one boom year, then nothing: one observation, not 600.
    const boom = samples({
      "2020": Array(500).fill(0.4),
      "2021": Array(40).fill(-0.02),
      "2022": Array(40).fill(-0.03),
      "2023": Array(40).fill(0.01),
    });
    expect(evidenceOpens(cohortStats(boom), "above")).toBe(false);
  });

  it("stays closed when the later years disagree (holdout)", () => {
    // Good early years, then the edge is gone.
    const faded = cohortStats(
      samples({
        "2016": Array(10).fill(0.1),
        "2017": Array(10).fill(0.1),
        "2018": Array(10).fill(0.1),
        "2019": Array(10).fill(-0.02),
        "2020": Array(10).fill(-0.01),
        "2021": Array(10).fill(-0.01),
      }),
    );
    expect(faded.early).toBeGreaterThan(0);
    expect(faded.late).toBeLessThan(0);
    expect(evidenceOpens(faded, "above")).toBe(false);
  });

  it("needs thirty fires and three years", () => {
    expect(evidenceOpens(cohortStats(samples({ "2020": Array(40).fill(0.1) })), "above")).toBe(false);
    expect(
      evidenceOpens(
        cohortStats(samples({ "2020": Array(5).fill(0.1), "2021": Array(5).fill(0.1), "2022": Array(5).fill(0.1) })),
        "above",
      ),
    ).toBe(false);
  });
});
