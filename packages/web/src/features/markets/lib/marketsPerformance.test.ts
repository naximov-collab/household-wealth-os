import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDemoPortfolioSnapshot } from "@/features/markets/data/demoPortfolio";
import { appendOwnerBatch } from "@/features/markets/lib/historyStore";
import type { PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";
import {
  RETURN_UNAVAILABLE,
  buildMarketsPerformance,
  largestFallToPrint,
  returnIsAvailable,
} from "@/features/markets/lib/marketsPerformance";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

function marketValueOf(snapshot: PortfolioSnapshot) {
  return (owner: string, account: string, stock: string) =>
    snapshot.marketValues?.[`${owner}|${account}|${stock}`] ?? null;
}

/** Both pages call this builder for the open book. Demo no longer substitutes a sample. */
function pageReports(snapshot: PortfolioSnapshot) {
  const args = {
    snapshot,
    ownerFilter: "ALL" as const,
    marketValueOf: marketValueOf(snapshot),
  };
  const markets = buildMarketsPerformance(args);
  const performance = buildMarketsPerformance(args);
  return { markets, performance };
}

describe("Markets and Performance describe the same open book", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("says the return is not available when the open holdings have no transaction history", () => {
    const snapshot = buildDemoPortfolioSnapshot();
    const { markets, performance } = pageReports(snapshot);

    expect(performance.asOf).toBe(markets.asOf);
    expect(performance.asOf).toBe("2026-08-03");
    expect(performance.asOf).not.toBe("2026-08-04");
    expect(performance.totalMarketValue).toBeCloseTo(markets.totalMarketValue, 2);
    expect(performance.xirrAnnual).toBe(markets.xirrAnnual);
    expect(performance.twrAnnual).toBe(markets.twrAnnual);
    expect(performance.maxDrawdown).toBe(markets.maxDrawdown);
    expect(markets.xirrAnnual).toBeNull();
    expect(markets.twrAnnual).toBeNull();
    expect(markets.maxDrawdown).toBeNull();
    expect(markets.maxDrawdown).not.toBe(0);
    expect(largestFallToPrint(markets)).toBeNull();
    expect(returnIsAvailable(markets)).toBe(false);
    expect(RETURN_UNAVAILABLE).toBe("Return is not available");
    expect(performance.valuationMethod).not.toBe("mark_to_today");
    expect(performance.totalMarketValue).not.toBeCloseTo(167_100, 0);
  });

  it("keeps Live on the open book when that book has a transaction history", () => {
    const snapshot = buildDemoPortfolioSnapshot();
    appendOwnerBatch({
      owner: "Alex",
      sourceFileName: "live.csv",
      fileHash: "abc",
      incoming: [
        {
          account: "ISA",
          tradeDate: "2024-01-15",
          settleDate: "2024-01-17",
          reference: "B1",
          description: "Tesla Inc 100 @ 20000",
          unitCostP: 20000,
          quantity: 100,
          valueGbp: -20000,
        },
        {
          account: "ISA",
          tradeDate: "2025-06-01",
          settleDate: "2025-06-03",
          reference: "B2",
          description: "Tesla Inc 50 @ 15000",
          unitCostP: 15000,
          quantity: 50,
          valueGbp: -8000,
        },
      ],
    });
    const { markets, performance } = pageReports(snapshot);

    expect(performance.asOf).toBe(markets.asOf);
    expect(performance.asOf).toBe("2026-08-03");
    expect(performance.asOf).not.toBe("2026-08-04");
    expect(performance.totalMarketValue).toBeCloseTo(markets.totalMarketValue, 2);
    expect(performance.xirrAnnual).toBe(markets.xirrAnnual);
    expect(returnIsAvailable(markets)).toBe(true);
    expect(markets.xirrAnnual).not.toBeNull();
    expect(markets.maxDrawdown).not.toBeNull();
    expect(largestFallToPrint(markets)).toBe(markets.maxDrawdown);
    expect(performance.totalMarketValue).not.toBeCloseTo(167_100, 0);
  });
});
