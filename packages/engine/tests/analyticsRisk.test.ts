import { describe, expect, it } from "vitest";
import {
  detectSwingPairs,
  regretLedger,
  roundTripStats,
  summariseSwingPairs,
  swingRecordByStock,
} from "../src/analytics.js";
import {
  annualisedVol,
  beta,
  correlation,
  correlationClusters,
  dailyReturns,
  effectiveBets,
} from "../src/riskMath.js";
import type { PortfolioEvent } from "../src/types.js";

function ev(
  partial: Partial<PortfolioEvent> &
    Pick<PortfolioEvent, "dt" | "kind" | "stock" | "qty" | "cash">,
): PortfolioEvent {
  return {
    sortKey: 0,
    account: "ISA",
    costDelta: 0,
    factor: 1,
    childStock: "",
    note: "",
    rawDesc: "",
    reference: "t",
    unitCostP: null,
    ...partial,
  };
}

describe("detectSwingPairs", () => {
  it("matches a sell then buy-back and counts share gain when buy is cheaper", () => {
    const events = [
      ev({
        dt: "2025-01-10",
        kind: "SELL",
        stock: "Tesla Inc",
        qty: 10,
        cash: 2500,
      }),
      ev({
        dt: "2025-03-01",
        kind: "BUY",
        stock: "Tesla Inc",
        qty: 10,
        cash: -2000,
      }),
    ];
    const pairs = detectSwingPairs(events);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]!.soldQty).toBe(10);
    expect(pairs[0]!.shareDelta).toBeCloseTo(2.5, 5);
    const stats = summariseSwingPairs(pairs);
    expect(stats.wins).toBe(1);
    expect(stats.hitRate).toBe(1);
    expect(swingRecordByStock(pairs)[0]!.stock).toBe("Tesla Inc");
  });
});

describe("roundTripStats", () => {
  it("scores a profitable buy→sell as a win", () => {
    const events = [
      ev({
        dt: "2024-06-01",
        kind: "BUY",
        stock: "Foo",
        qty: 5,
        cash: -500,
      }),
      ev({
        dt: "2024-09-01",
        kind: "SELL",
        stock: "Foo",
        qty: 5,
        cash: 750,
      }),
    ];
    const s = roundTripStats(events);
    expect(s.pairCount).toBe(1);
    expect(s.wins).toBe(1);
    expect(s.hitRate).toBe(1);
  });
});

describe("regretLedger", () => {
  it("flags left-on-table when price rose after a sell", () => {
    const events = [
      ev({
        dt: "2025-01-01",
        kind: "SELL",
        stock: "Bar",
        qty: 4,
        cash: 400,
      }),
    ];
    const rows = regretLedger(events, { Bar: 150 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.regretGbp).toBeCloseTo(4 * 150 - 400, 5);
    expect(rows[0]!.changePct).toBeCloseTo(0.5, 5);
  });
});

describe("riskMath", () => {
  it("computes daily returns and annualised vol", () => {
    const closes = [100, 101, 102, 101, 103];
    const r = dailyReturns(closes);
    expect(r).toHaveLength(4);
    expect(annualisedVol(r)).toBeGreaterThan(0);
  });

  it("beta of a series against itself is ~1", () => {
    const r = [0.01, -0.02, 0.015, 0.0, -0.01, 0.02];
    expect(beta(r, r)).toBeCloseTo(1, 5);
  });

  it("clusters highly correlated names", () => {
    const base = [0.01, -0.01, 0.02, -0.015, 0.01, 0.0, 0.005, -0.008];
    const long = [...base, ...base, ...base];
    const noisy = long.map((x, i) => x + (i % 2 === 0 ? 0.0001 : -0.0001));
    const indie = long.map((_, i) => ((i * 17) % 7) / 100 - 0.03);
    const clusters = correlationClusters(
      [
        { symbol: "TSLA", returns: long },
        { symbol: "NVDA", returns: noisy },
        { symbol: "VWRL", returns: indie },
      ],
      0.85,
    );
    const big = clusters.find((c) => c.symbols.includes("TSLA"));
    expect(big?.symbols).toEqual(expect.arrayContaining(["TSLA", "NVDA"]));
    expect(correlation(long, noisy)!).toBeGreaterThan(0.9);
  });

  it("effective bets falls as concentration rises", () => {
    expect(effectiveBets([0.5, 0.5])).toBeCloseTo(2, 5);
    expect(effectiveBets([1])).toBeCloseTo(1, 5);
    expect(effectiveBets([0.8, 0.1, 0.1])!).toBeLessThan(2);
  });
});
