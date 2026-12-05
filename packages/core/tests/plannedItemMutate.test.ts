import { describe, expect, it } from "vitest";
import { scheduledHitInMonth, type CashflowItem } from "../src/cashflow";
import {
  deletePlannedItemFromMonth,
  editPlannedItemFromMonth,
} from "../src/plannedItemMutate";

function monthlyRent(
  whenMonth: string,
  amount = 1000,
  id = "rent",
): CashflowItem {
  return {
    id,
    label: "Rent",
    kind: "bill",
    amount,
    cadence: "monthly",
    whenMonth,
    person: "joint",
    notes: "on the 1st",
  };
}

describe("editPlannedItemFromMonth", () => {
  it("updates a once plan in place", () => {
    const once: CashflowItem = {
      id: "hol",
      label: "Holiday",
      kind: "discretionary",
      amount: 500,
      cadence: "once",
      whenMonth: "2026-12",
      person: "joint",
      notes: "2026-12-15",
    };
    const { items, changed, addedIds } = editPlannedItemFromMonth(
      [once],
      "hol",
      "2026-12",
      { ...once, amount: 600, label: "Ski trip" },
    );
    expect(changed).toBe(true);
    expect(items).toHaveLength(1);
    expect(items[0].amount).toBe(600);
    expect(addedIds).toEqual([]);
    expect(scheduledHitInMonth(items[0], "2026-12").expense).toBe(600);
  });

  it("splits monthly plan when editing from a later month", () => {
    const item = monthlyRent("2026-10");
    const { items, addedIds } = editPlannedItemFromMonth(
      [item],
      "rent",
      "2027-01",
      { ...item, amount: 1200, label: "Rent (new)" },
    );
    expect(items).toHaveLength(2);
    expect(addedIds).toHaveLength(1);
    const [head, tail] = items;
    expect(head.endsBefore).toBe("2027-01");
    expect(head.amount).toBe(1000);
    expect(tail.whenMonth).toBe("2027-01");
    expect(tail.amount).toBe(1200);
    expect(scheduledHitInMonth(head, "2026-11").expense).toBe(1000);
    expect(scheduledHitInMonth(head, "2027-01").expense).toBe(0);
    expect(scheduledHitInMonth(tail, "2026-12").expense).toBe(0);
    expect(scheduledHitInMonth(tail, "2027-01").expense).toBe(1200);
  });

  it("split tail keeps the series end so a truncated plan does not resurrect", () => {
    // Rent runs Jan–Jun 2026 (deleted from July onward), then the amount is edited from April.
    const item: CashflowItem = { ...monthlyRent("2026-01"), endsBefore: "2026-07" };
    const { items } = editPlannedItemFromMonth([item], "rent", "2026-04", {
      ...monthlyRent("2026-01"),
      amount: 1200,
    });
    expect(items).toHaveLength(2);
    const [head, tail] = items;
    expect(head.endsBefore).toBe("2026-04");
    expect(tail.endsBefore).toBe("2026-07");
    expect(scheduledHitInMonth(tail, "2026-06").expense).toBe(1200);
    expect(scheduledHitInMonth(tail, "2026-07").expense).toBe(0);
    expect(scheduledHitInMonth(tail, "2026-08").expense).toBe(0);
  });

  it("replaces monthly plan in place when editing from series start", () => {
    const item = monthlyRent("2026-10");
    const { items, addedIds } = editPlannedItemFromMonth(
      [item],
      "rent",
      "2026-10",
      { ...item, amount: 1100 },
    );
    expect(items).toHaveLength(1);
    expect(addedIds).toEqual([]);
    expect(items[0].amount).toBe(1100);
    expect(items[0].endsBefore).toBeUndefined();
    expect(scheduledHitInMonth(items[0], "2026-10").expense).toBe(1100);
  });
});

describe("deletePlannedItemFromMonth", () => {
  it("removes a once plan", () => {
    const once: CashflowItem = {
      id: "x",
      label: "Bonus",
      kind: "income",
      amount: 2000,
      cadence: "once",
      whenMonth: "2027-03",
      person: "joint",
    };
    const { items, removedIds } = deletePlannedItemFromMonth(
      [once],
      "x",
      "2027-03",
    );
    expect(items).toEqual([]);
    expect(removedIds).toEqual(["x"]);
  });

  it("truncates monthly plan from a later month", () => {
    const item = monthlyRent("2026-10");
    const { items, removedIds } = deletePlannedItemFromMonth(
      [item],
      "rent",
      "2027-01",
    );
    expect(removedIds).toEqual([]);
    expect(items).toHaveLength(1);
    expect(items[0].endsBefore).toBe("2027-01");
    expect(scheduledHitInMonth(items[0], "2026-12").expense).toBe(1000);
    expect(scheduledHitInMonth(items[0], "2027-01").expense).toBe(0);
  });

  it("removes monthly plan when deleting from series start", () => {
    const item = monthlyRent("2026-10");
    const { items, removedIds } = deletePlannedItemFromMonth(
      [item],
      "rent",
      "2026-10",
    );
    expect(items).toEqual([]);
    expect(removedIds).toEqual(["rent"]);
  });
});
