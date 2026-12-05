import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONVICTION_RULES,
  evaluateRulesForSymbol,
  gradeSwingPair,
  planSwingSell,
  swingSliceQty,
} from "../src/index.js";
import type { TapeStats } from "../src/index.js";

describe("swing slice", () => {
  it("takes 25% of the position by default", () => {
    expect(swingSliceQty(100)).toBe(25);
    expect(swingSliceQty(100, 0.25)).toBe(25);
  });

  it("plans a US swing sell with break-even below the sale", () => {
    const plan = planSwingSell({
      heldQty: 100,
      sellPrice: 250,
      exchange: "US",
    });
    expect(plan.sellQty).toBe(25);
    expect(plan.proceedsGbp).toBe(6250);
    expect(plan.breakEvenBuyPrice).not.toBeNull();
    expect(plan.breakEvenBuyPrice!).toBeLessThan(250);
    expect(plan.roundTripCostGbp).toBeGreaterThan(0);
  });

  it("grades a buy-back that adds shares", () => {
    const g = gradeSwingPair({
      symbol: "TSLA",
      soldQty: 25,
      sellPrice: 250,
      buyPrice: 200,
      exchange: "US",
    });
    expect(g).not.toBeNull();
    expect(g!.shareDelta).toBeGreaterThan(0);
    expect(g!.buyQty).toBeGreaterThan(25);
  });
});

describe("rules", () => {
  const stats = (rsi14: number): TapeStats => ({
    lastClose: 250,
    lastDay: "2026-09-03",
    rsi14,
    range: null,
    trend: {
      ma50: 240,
      ma200: 200,
      above50: true,
      above200: true,
    },
    change1m: 5,
    change3m: 10,
    change1y: 40,
  });

  it("fires swing-sell when RSI is overbought on a conviction name", () => {
    const hits = evaluateRulesForSymbol(
      DEFAULT_CONVICTION_RULES("TSLA"),
      stats(72),
      { convictionSymbols: ["TSLA"], preArmRsiDistance: 5 },
    );
    expect(hits.some((h) => h.intent === "swing-sell")).toBe(true);
  });

  it("suggests pre-arm when RSI approaches the sell zone", () => {
    const hits = evaluateRulesForSymbol(
      DEFAULT_CONVICTION_RULES("TSLA"),
      stats(66),
      { convictionSymbols: ["TSLA"], preArmRsiDistance: 5 },
    );
    expect(hits.some((h) => h.kind === "prearm-rsi")).toBe(true);
  });

  it("stays quiet for non-conviction names", () => {
    const hits = evaluateRulesForSymbol(
      DEFAULT_CONVICTION_RULES("TSLA"),
      stats(75),
      { convictionSymbols: ["VWRL.L"], preArmRsiDistance: 5 },
    );
    expect(hits).toHaveLength(0);
  });
});
