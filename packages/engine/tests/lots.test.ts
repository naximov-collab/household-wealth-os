import { describe, expect, it } from "vitest";
import {
  buildEvents,
  processEvents,
  lotPadStatus,
  summarizeLotsPad,
  type PortfolioEvent,
} from "../src/index.js";

function buy(
  dt: string,
  account: string,
  stock: string,
  qty: number,
  cost: number,
  ref = "B1",
): PortfolioEvent {
  return {
    dt,
    sortKey: 50,
    account,
    kind: "BUY",
    stock,
    qty,
    cash: -cost,
    costDelta: cost,
    factor: 1,
    childStock: "",
    note: "BUY",
    rawDesc: "",
    reference: ref,
    unitCostP: null,
  };
}

function sell(
  dt: string,
  account: string,
  stock: string,
  qty: number,
  proceeds: number,
  ref = "S1",
): PortfolioEvent {
  return {
    dt,
    sortKey: 50,
    account,
    kind: "SELL",
    stock,
    qty,
    cash: proceeds,
    costDelta: 0,
    factor: 1,
    childStock: "",
    note: "SELL",
    rawDesc: "",
    reference: ref,
    unitCostP: null,
  };
}

describe("FIFO lots for PAD 30-day (per purchase)", () => {
  it("keeps separate lots per buy date", () => {
    const out = processEvents([
      buy("2026-01-01", "ISA", "TestCo", 10, 100, "B1"),
      buy("2026-01-20", "ISA", "TestCo", 5, 60, "B2"),
    ]);
    const r = out.results.find((x) => x.stock === "TestCo")!;
    expect(r.heldQty).toBe(15);
    expect(r.openLots).toHaveLength(2);
    expect(r.openLots[0].acquiredOn).toBe("2026-01-01");
    expect(r.openLots[0].qty).toBe(10);
    expect(r.openLots[1].acquiredOn).toBe("2026-01-20");
    expect(r.openLots[1].qty).toBe(5);
  });

  it("sells FIFO — older purchase consumed first", () => {
    const out = processEvents([
      buy("2026-01-01", "ISA", "TestCo", 10, 100, "B1"),
      buy("2026-01-20", "ISA", "TestCo", 5, 60, "B2"),
      sell("2026-02-01", "ISA", "TestCo", 12, 150, "S1"),
    ]);
    const r = out.results.find((x) => x.stock === "TestCo")!;
    expect(r.heldQty).toBeCloseTo(3, 5);
    expect(r.openLots).toHaveLength(1);
    expect(r.openLots[0].acquiredOn).toBe("2026-01-20");
    expect(r.openLots[0].qty).toBeCloseTo(3, 5);
  });

  it("split multiplies each lot qty, keeps acquire dates", () => {
    const out = processEvents([
      buy("2026-01-01", "ISA", "TestCo", 2, 200, "B1"),
      {
        dt: "2026-01-15",
        sortKey: 10,
        account: "ISA",
        kind: "SPLIT",
        stock: "TestCo",
        qty: 0,
        cash: 0,
        costDelta: 0,
        factor: 4,
        childStock: "",
        note: "4-for-1",
        rawDesc: "",
        reference: "",
        unitCostP: null,
      },
    ]);
    const r = out.results.find((x) => x.stock === "TestCo")!;
    expect(r.heldQty).toBe(8);
    expect(r.openLots).toHaveLength(1);
    expect(r.openLots[0].qty).toBe(8);
    expect(r.openLots[0].acquiredOn).toBe("2026-01-01");
  });

  it("PAD status is per lot, not whole holding", () => {
    const out = processEvents([
      buy("2026-06-01", "ISA", "TestCo", 10, 100, "B1"),
      buy("2026-07-20", "ISA", "TestCo", 4, 50, "B2"),
    ]);
    const r = out.results.find((x) => x.stock === "TestCo")!;
    const asOf = "2026-07-25";
    const pad = summarizeLotsPad(r.openLots, asOf, 30);

    // First lot: free from 2026-07-01 → unrestricted
    // Second lot: free from 2026-08-19 → restricted
    expect(pad.restrictedLotCount).toBe(1);
    expect(pad.sellableQty).toBeCloseTo(10, 5);
    expect(pad.restrictedQty).toBeCloseTo(4, 5);
    expect(pad.nextFreeOn).toBe("2026-08-19");

    const s0 = lotPadStatus(r.openLots[0], asOf, 30);
    const s1 = lotPadStatus(r.openLots[1], asOf, 30);
    expect(s0.restricted).toBe(false);
    expect(s1.restricted).toBe(true);
    expect(s1.daysRemaining).toBeGreaterThan(0);
  });
});
