import { describe, expect, it } from "vitest";
import { buildEquityCurveFromTransactions } from "../src/performanceEquity.js";
import type { RawTransaction } from "../src/types.js";

describe("buildEquityCurveFromTransactions historical", () => {
  function tx(
    p: Partial<RawTransaction> &
      Pick<RawTransaction, "tradeDate" | "reference" | "description">,
  ): RawTransaction {
    return {
      account: "ISA",
      settleDate: p.tradeDate,
      unitCostP: null,
      quantity: 0,
      valueGbp: 0,
      ...p,
    };
  }

  it("uses historical closes when provided", () => {
    const txns = [
      tx({
        tradeDate: "2024-01-02",
        reference: "B1",
        description: "Demo Co 10 @ 100",
        quantity: 10,
        valueGbp: -1000,
      }),
    ];
    const historical = new Map<string, number>([
      ["2024-01-02", 10],
      ["2024-06-01", 12],
    ]);
    const { points, valuationMethod } = buildEquityCurveFromTransactions(txns, {
      asOf: "2024-06-01",
      historicalGbpPerShare: { "Demo Co": historical },
      terminalMarketValue: 120,
    });
    expect(valuationMethod).toBe("historical");
    expect(
      points.some((p) => p.date === "2024-06-01" && p.marketValue === 120),
    ).toBe(true);
  });
});
