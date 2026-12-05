import { describe, expect, it } from "vitest";
import {
  applyEquityShareMarks,
  buildVestTimeline,
  daysToMaturity,
  defaultMaturityFromStart,
  equityGrantsToNetWorthLines,
  equityNetWorthValue,
  exerciseCost,
  intrinsicValue,
  optionsMarketValue,
  vestProgress,
} from "../src/equityComp";
import {
  concentrationWarnings,
  costPerShare,
  effectiveMark,
  isMarkStale,
  markPerShare,
  privateHoldingsToNetWorthLines,
  totalPrivateMark,
} from "../src/privateMarkets";
import {
  buildDemoEquityGrants,
  buildDemoPrivateHoldings,
} from "../src/demoIlliquid";

describe("equityComp", () => {
  it("default maturity is +3 years", () => {
    expect(defaultMaturityFromStart("2025-11-01")).toBe("2028-11-01");
  });

  it("computes intrinsic and progress", () => {
    const g = buildDemoEquityGrants()[1];
    expect(intrinsicValue(g)).toBeGreaterThan(0);
    const p = vestProgress(g, "2026-08-04");
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    expect(equityNetWorthValue(g, "2026-08-04")).toBeGreaterThan(0);
    expect(daysToMaturity(g, "2026-08-04")).toBeGreaterThan(0);
  });

  it("exports NW lines and timeline", () => {
    const asOf = "2026-08-04";
    const lines = equityGrantsToNetWorthLines(buildDemoEquityGrants(), asOf);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.moduleId === "equity-comp")).toBe(true);
    const tl = buildVestTimeline(buildDemoEquityGrants(), asOf);
    expect(tl.length).toBe(2);
  });

  it("applies live GBP marks by ticker", () => {
    const grants = buildDemoEquityGrants().map((g) => ({
      ...g,
      ticker: "NWG.L",
      shareMark: 1,
    }));
    const next = applyEquityShareMarks(
      grants,
      { "NWG.L": 5.25 },
      "2026-08-06T12:00:00Z",
    );
    expect(next[0].shareMark).toBe(5.25);
    expect(next[0].markAsOf).toBe("2026-08-06");
    expect(next.every((g) => g.ticker === "NWG.L")).toBe(true);
  });

  it("matches EquatePlus Sharesave valuation (qty × mark, estimated gain)", () => {
    // From EquatePlus screenshot: 2023 plan
    const g = {
      ...buildDemoEquityGrants()[0],
      quantity: 2403,
      optionPrice: 1.42,
      shareMark: 7.13,
      status: "saving" as const,
    };
    expect(optionsMarketValue(g)).toBeCloseTo(17_133.39, 1);
    expect(intrinsicValue(g)).toBeCloseTo(13_721.13, 1);
    expect(exerciseCost(g)).toBeCloseTo(3_412.26, 1);
    expect(equityNetWorthValue(g, "2026-08-06")).toBeCloseTo(17_133.39, 1);
    // Market = gain + exercise cost
    expect(optionsMarketValue(g)).toBeCloseTo(
      intrinsicValue(g) + exerciseCost(g),
      1,
    );
  });
});

describe("privateMarkets", () => {
  it("effective mark applies haircut", () => {
    const oakmere = buildDemoPrivateHoldings().find((h) => h.company === "Oakmere Robotics")!;
    expect(effectiveMark(oakmere)).toBeCloseTo(3_200 * 0.9, 0);
  });

  it("tracks quantity and per-share cost/mark", () => {
    const northbridge = buildDemoPrivateHoldings().find((h) => h.company === "Northbridge Cycles")!;
    expect(northbridge.quantity).toBe(250);
    expect(costPerShare(northbridge)).toBeCloseTo(20, 5);
    expect(markPerShare(northbridge)).toBeCloseTo(20, 5);
  });

  it("flags stale marks", () => {
    const northbridge = buildDemoPrivateHoldings().find((h) => h.company === "Northbridge Cycles")!;
    expect(isMarkStale(northbridge, "2026-08-04")).toBe(true);
  });

  it("concentration warnings fire on small liquid NW", () => {
    const holdings = buildDemoPrivateHoldings();
    const w = concentrationWarnings(holdings, 20_000);
    expect(w.length).toBeGreaterThan(0);
    expect(totalPrivateMark(holdings)).toBeGreaterThan(0);
    const lines = privateHoldingsToNetWorthLines(holdings, "2026-08-04");
    expect(lines.every((l) => l.moduleId === "private")).toBe(true);
  });
});
