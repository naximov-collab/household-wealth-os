import { describe, expect, it } from "vitest";
import {
  analyseFromTransactions,
  analyseHlWorkbookValidated,
  processEvents,
  type RawTransaction,
} from "../src/index.js";

function row(
  partial: Partial<RawTransaction> &
    Pick<RawTransaction, "reference" | "description">,
): RawTransaction {
  return {
    account: "ISA",
    tradeDate: "2024-01-02",
    settleDate: "2024-01-04",
    unitCostP: 100,
    quantity: 10,
    valueGbp: -10,
    ...partial,
  };
}

describe("closed / never-held names stay off the open book", () => {
  it("activity that buys then fully sells a ticker leaves no open holding", () => {
    const out = analyseFromTransactions([
      row({
        reference: "B100000001",
        description: "TestCo Ltd 10 @  100",
        quantity: 10,
        valueGbp: -10,
      }),
      row({
        tradeDate: "2025-06-01",
        settleDate: "2025-06-03",
        reference: "S100000002",
        description: "TestCo Ltd 10 @  120",
        unitCostP: 120,
        quantity: 10,
        valueGbp: 12,
      }),
    ]);

    const line = out.results.find((r) => r.stock === "TestCo Ltd");
    expect(line).toBeTruthy();
    expect(line!.heldQty).toBe(0);
    expect(line!.openLots).toEqual([]);
    expect(out.results.filter((r) => r.heldQty > 1e-6)).toEqual([]);
    expect(out.summary.openPositions).toBe(0);
  });

  it("a later full sell in a website-style CSV does not leave an open line", () => {
    const csv = `Portfolio Summary
Valuation as at,17-08-2026 16:17

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"02/01/2024","04/01/2024","B100000001","TestCo Ltd 10 @  100","100","10.000000","-10.00"
"01/06/2025","03/06/2025","S100000002","TestCo Ltd 10 @  120","120","10.000000","12.00"
"03/07/2026","03/07/2026","MANAGE FEE","HL Stocks & Shares ISA To A/C 01C0000000000","n/a","n/a","-12.50"
`;
    const result = analyseHlWorkbookValidated(
      new TextEncoder().encode(csv),
      {
        fileMeta: {
          name: "portfolio-summary.csv",
          size: csv.length,
          type: "text/csv",
        },
      },
    );
    expect(result.output).toBeTruthy();
    const open = result.output!.results.filter((r) => r.heldQty > 1e-6);
    expect(open).toEqual([]);
    expect(result.output!.summary.openPositions).toBe(0);
  });

  it("does not invent an open holding from a corporate action when the file never traded that name", () => {
    const out = analyseFromTransactions([
      row({
        tradeDate: "2026-01-02",
        reference: "B200000001",
        description: "SpaceX USD0.001 A 1 @  100",
        quantity: 1,
        valueGbp: -1,
      }),
    ]);

    const open = out.results.filter((r) => r.heldQty > 1e-6);
    expect(open).toHaveLength(1);
    expect(open[0]?.stock).toBe("SpaceX");
    expect(out.results.some((r) => /easyjet/i.test(r.stock))).toBe(false);
  });

  it("rights on a name that was later sold out do not leave residual lots", () => {
    const out = processEvents([
      {
        dt: "2020-06-17",
        sortKey: 50,
        account: "ISA",
        kind: "BUY",
        stock: "TestRights Co",
        qty: 47,
        cash: -100,
        costDelta: 100,
        factor: 1,
        childStock: "",
        note: "BUY",
        rawDesc: "",
        reference: "B1",
        unitCostP: null,
      },
      {
        dt: "2021-09-23",
        sortKey: 40,
        account: "ISA",
        kind: "RIGHTS",
        stock: "TestRights Co",
        qty: 31,
        cash: -12,
        costDelta: 12,
        factor: 1,
        childStock: "",
        note: "rights",
        rawDesc: "",
        reference: "",
        unitCostP: null,
      },
      {
        dt: "2025-09-19",
        sortKey: 50,
        account: "ISA",
        kind: "SELL",
        stock: "TestRights Co",
        qty: 78,
        cash: 80,
        costDelta: 0,
        factor: 1,
        childStock: "",
        note: "SELL",
        rawDesc: "",
        reference: "S1",
        unitCostP: null,
      },
    ]);
    const r = out.results.find((x) => x.stock === "TestRights Co")!;
    expect(r.heldQty).toBe(0);
    expect(r.openLots).toEqual([]);
    expect(out.summary.openPositions).toBe(0);
  });
});
