import { describe, expect, it } from "vitest";
import type { TaggedHolding } from "./portfolioTypes";
import { realisedExtremes } from "./realisedExtremes";

function h(stock: string, owner: "Alex" | "Sam", realizedPnl: number, heldQty = 0): TaggedHolding {
  return { stock, owner, realizedPnl, heldQty } as unknown as TaggedHolding;
}

describe("realisedExtremes", () => {
  const book = [
    h("Palantir", "Alex", 48521),
    h("VG Acquisition", "Alex", -1989),
    h("Ubiquiti", "Sam", 25318),
    h("Tesla", "Alex", 30362, 10), // still held: not a sale
    h("Tiny", "Sam", 0.001),
  ];

  it("picks the best and worst fully sold holding for the household", () => {
    const { best, worst } = realisedExtremes(book, "ALL");
    expect(best?.stock).toBe("Palantir");
    expect(worst?.stock).toBe("VG Acquisition");
  });

  it("keeps to one owner", () => {
    const { best, worst } = realisedExtremes(book, "Sam");
    expect(best?.stock).toBe("Ubiquiti");
    expect(worst?.stock).toBe("Ubiquiti");
  });

  it("is empty when nothing was fully sold", () => {
    expect(realisedExtremes([h("Tesla", "Alex", 5, 3)], "ALL")).toEqual({ best: undefined, worst: undefined });
  });
});
