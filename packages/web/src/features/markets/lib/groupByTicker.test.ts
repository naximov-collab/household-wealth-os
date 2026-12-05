import { describe, expect, it } from "vitest";
import {
  groupHoldingRowsByTicker,
  type HoldingDisplayRow,
} from "@/features/markets/lib/groupByTicker";

function row(
  overrides: Partial<HoldingDisplayRow> & Pick<HoldingDisplayRow, "key" | "heldCost" | "marketValue">,
): HoldingDisplayRow {
  return {
    stock: "Tesla Inc",
    stockName: "Tesla Inc",
    ticker: "TSLA",
    owners: ["Alex"],
    accounts: ["ISA"],
    heldQty: 10,
    unrealised:
      overrides.marketValue != null ? overrides.marketValue - overrides.heldCost : null,
    realizedPnl: 0,
    owner: "Alex",
    account: "ISA",
    ...overrides,
  };
}

describe("groupHoldingRowsByTicker", () => {
  it("sums quantity, cost and value across accounts and recomputes P&L", () => {
    const [g] = groupHoldingRowsByTicker([
      row({ key: "a", heldCost: 5_000, marketValue: 8_000, heldQty: 10 }),
      row({ key: "b", heldCost: 2_000, marketValue: 2_500, heldQty: 4, accounts: ["SIPP"] }),
    ]);
    expect(g.heldQty).toBe(14);
    expect(g.heldCost).toBe(7_000);
    expect(g.marketValue).toBe(10_500);
    expect(g.unrealised).toBe(3_500);
    expect(g.accounts).toEqual(["ISA", "SIPP"]);
  });

  it("keeps an unpriced line at cost instead of counting it as a total loss", () => {
    const [g] = groupHoldingRowsByTicker([
      row({ key: "a", heldCost: 5_000, marketValue: 8_000 }),
      row({ key: "b", heldCost: 10_000, marketValue: null, owners: ["Sam"] }),
    ]);
    expect(g.marketValue).toBe(18_000);
    expect(g.unrealised).toBe(3_000);
  });

  it("stays unpriced when no line in the group has a price", () => {
    const [g] = groupHoldingRowsByTicker([
      row({ key: "a", heldCost: 5_000, marketValue: null }),
      row({ key: "b", heldCost: 1_000, marketValue: null }),
    ]);
    expect(g.marketValue).toBeNull();
    expect(g.unrealised).toBeNull();
    expect(g.heldCost).toBe(6_000);
  });
});
