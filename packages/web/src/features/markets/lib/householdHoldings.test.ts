import { describe, expect, it } from "vitest";
import { mergeHouseholdLines } from "@/features/markets/lib/householdHoldings";

describe("mergeHouseholdLines", () => {
  it("joins one company held under two tickers by its imported name", () => {
    const rows = mergeHouseholdLines([
      { symbol: "GOOG", name: "Alphabet Inc NPV C", owner: "Sam", account: "ISA", valueGbp: 2500 },
      { symbol: "GOOGL", name: "Alphabet Inc NPV C", owner: "Sam", account: "SIPP", valueGbp: 5450 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.symbol).toBe("GOOG");
    expect(rows[0]!.valueGbp).toBe(7950);
    expect(rows[0]!.accounts).toHaveLength(2);
  });

  it("joins by ticker when the names differ, and an unpriced name to its priced twin", () => {
    const rows = mergeHouseholdLines([
      { symbol: "TSLA", name: "Tesla Inc", owner: "Alex", account: "ISA", valueGbp: 100 },
      { symbol: "TSLA", name: "Tesla Inc Com", owner: "Alex", account: "SIPP", valueGbp: 50 },
      { symbol: null, name: "Tesla Inc", owner: "Sam", account: "ISA", valueGbp: 25 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.valueGbp).toBe(175);
  });

  it("keeps different companies apart and skips lines with no value", () => {
    const rows = mergeHouseholdLines([
      { symbol: "ASML", name: "ASML Holding NV", owner: "Alex", account: "ISA", valueGbp: 10 },
      { symbol: null, name: "Bumble Inc", owner: "Alex", account: "ISA", valueGbp: 5 },
      { symbol: null, name: "Gone plc", owner: "Alex", account: "ISA", valueGbp: 0 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["ASML Holding NV", "Bumble Inc"]);
  });
});
