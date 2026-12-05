import { describe, expect, it } from "vitest";
import {
  fundValOpportunityScore,
  percentileInHistory,
  scoreFundValVsHistory,
} from "../src/fundVal.js";

describe("percentileInHistory", () => {
  it("places the current value in the sorted series", () => {
    const hit = percentileInHistory(20, [10, 15, 25, 30]);
    expect(hit?.sampleSize).toBe(4);
    expect(hit!.percentile).toBeGreaterThan(0.2);
    expect(hit!.percentile).toBeLessThan(0.6);
  });

  it("needs at least three history points", () => {
    expect(percentileInHistory(10, [1, 2])).toBeNull();
  });
});

describe("scoreFundValVsHistory", () => {
  it("marks a low PE as cheap versus own history", () => {
    const rows = scoreFundValVsHistory(
      { forwardPe: 18, pegRatio: 1.1, revenueGrowth: 0.2, fcfMargin: 0.25 },
      {
        forwardPe: { values: [30, 28, 26, 24, 22] },
        pegRatio: { values: [2.2, 2.0, 1.8, 1.6, 1.5] },
        revenueGrowth: { values: [0.05, 0.08, 0.1, 0.12, 0.15] },
        fcfMargin: { values: [0.1, 0.12, 0.14, 0.16, 0.18] },
      },
    );
    const pe = rows.find((r) => r.key === "forwardPe");
    expect(pe?.band).toBe("cheap");
    const growth = rows.find((r) => r.key === "revenueGrowth");
    expect(growth?.band).toBe("strong");
    expect(fundValOpportunityScore(rows)).toBeGreaterThan(0.55);
  });
});


describe("fundValOpportunityScore thin history", () => {
  it("returns 0 when every row is thin", () => {
    const rows = scoreFundValVsHistory(
      { forwardPe: 20 },
      { forwardPe: { values: [18, 19] } }, // <3 history points → thin
    );
    expect(rows.every((r) => r.band === "thin")).toBe(true);
    expect(fundValOpportunityScore(rows)).toBe(0);
  });
});
