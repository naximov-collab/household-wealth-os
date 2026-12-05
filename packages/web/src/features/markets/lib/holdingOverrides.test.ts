import { describe, expect, it } from "vitest";
import {
  adjustmentSizeState,
  applyHoldingSizeOverride,
  sizeAdjustmentReviews,
  stampSizeBaseline,
  type HoldingOverride,
  type HoldingOverridesFile,
} from "@/features/markets/lib/holdingOverrides";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";

function override(partial: Partial<HoldingOverride> & Pick<HoldingOverride, "heldQty">): HoldingOverride {
  return {
    key: "Alex|SIPP|Unilever plc",
    owner: "Alex",
    account: "SIPP",
    stock: "Unilever plc",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...partial,
  };
}

function holding(heldQty: number, heldCost: number): TaggedHolding {
  return {
    owner: "Alex",
    account: "SIPP",
    stock: "Unilever plc",
    heldQty,
    heldCost,
  } as TaggedHolding;
}

describe("manual quantity adjustments", () => {
  it("does not resurrect a closed holding, even from a legacy adjustment with no baseline", () => {
    const legacy = override({ heldQty: 57, heldCost: 388 });
    const closed = holding(0, 0);
    expect(adjustmentSizeState(closed, legacy)).toBe("review");
    expect(applyHoldingSizeOverride(closed, legacy).heldQty).toBe(0);
    expect(applyHoldingSizeOverride(closed, legacy).heldCost).toBe(0);
  });

  it("still applies a legacy adjustment while the imported line is open", () => {
    const legacy = override({ heldQty: 57 });
    const open = holding(65, 3157.42);
    expect(adjustmentSizeState(open, legacy)).toBe("applied");
    expect(applyHoldingSizeOverride(open, legacy).heldQty).toBe(57);
    expect(applyHoldingSizeOverride(open, legacy).heldCost).toBe(3157.42);
  });

  it("steps aside when a new import moves the quantity the adjustment was based on", () => {
    const saved = stampSizeBaseline(override({ heldQty: 57 }), holding(57, 2993.64));
    expect(saved.baselineQty).toBe(57);
    expect(saved.baselineCost).toBeCloseTo(2993.64, 2);
    const afterSale = holding(0, 0);
    expect(adjustmentSizeState(afterSale, saved)).toBe("review");
    expect(applyHoldingSizeOverride(afterSale, saved).heldQty).toBe(0);

    const partial = holding(40, 2000);
    expect(adjustmentSizeState(partial, saved)).toBe("review");
    expect(applyHoldingSizeOverride(partial, saved)).toMatchObject({
      heldQty: 40,
      heldCost: 2000,
    });
  });

  it("keeps applying while the imported quantity is unchanged", () => {
    const saved = stampSizeBaseline(override({ heldQty: 50, heldCost: 100 }), holding(57, 2993.64));
    const same = holding(57, 2993.64);
    expect(adjustmentSizeState(same, saved)).toBe("applied");
    expect(applyHoldingSizeOverride(same, saved)).toMatchObject({ heldQty: 50, heldCost: 100 });
  });

  it("names the stale Unilever adjustment in import notes", () => {
    const file: HoldingOverridesFile = {
      version: 1,
      updatedAt: "2026-11-30T00:00:00.000Z",
      overrides: [override({ heldQty: 57 })],
    };
    const notes = sizeAdjustmentReviews([holding(0, 0)], file);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.message).toMatch(/Unilever plc/);
    expect(notes[0]?.message).toMatch(/closed/);
    expect(notes[0]?.message).toMatch(/57 shares/);
    expect(notes[0]?.message).toMatch(/not being used/);
  });
});
