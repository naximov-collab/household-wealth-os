import { describe, expect, it } from "vitest";
import { accountSplit } from "./accountSplit";

describe("accountSplit", () => {
  it("adds lines per owner and wrapper, largest first, unpriced at cost", () => {
    const split = accountSplit([
      { owner: "Alex", account: "ISA", marketValue: 100, heldCost: 80 },
      { owner: "Alex", account: "ISA", marketValue: null, heldCost: 50 },
      { owner: "Sam", account: "SIPP", marketValue: 250, heldCost: 300 },
    ]);
    expect(split).toEqual([
      { label: "Sam SIPP", amount: 250, weight: 0.625 },
      { label: "Alex ISA", amount: 150, weight: 0.375 },
    ]);
  });

  it("is empty with no lines", () => {
    expect(accountSplit([])).toEqual([]);
  });
});

describe("concentration", () => {
  it("says how many equal holdings the book behaves like, and the biggest share", async () => {
    const { concentration } = await import("@/features/markets/lib/accountSplit");
    const c = concentration([
      { stock: "Tesla", marketValue: 50, heldCost: 1 },
      { stock: "A", marketValue: 25, heldCost: 1 },
      { stock: "B", marketValue: 25, heldCost: 1 },
    ])!;
    expect(c.effective).toBeCloseTo(1 / (0.25 + 0.0625 + 0.0625), 9);
    expect(c.biggest).toEqual({ name: "Tesla", weight: 0.5 });
    expect(concentration([])).toBeNull();
  });
});
