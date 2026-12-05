import { describe, expect, it } from "vitest";
import type { HistoricCategoryBucket } from "@investment-tracker/core";
import {
  colorsForCategories,
  summariseCategories,
} from "@/features/cashflow/lib/categorySummary";

const buckets: HistoricCategoryBucket[] = [
  { category: "Salary", amount: 4200, count: 1, role: "income" },
  { category: "Housing", amount: -1480, count: 1, role: "spend" },
  { category: "Groceries", amount: -86.4, count: 2, role: "spend" },
  { category: "Transport", amount: -12.4, count: 1, role: "spend" },
  { category: "Transfers", amount: -200, count: 1, role: "transfer" },
];

describe("summariseCategories", () => {
  it("keeps each category total and the month spend and income figures", () => {
    const summary = summariseCategories(buckets, 1578.8, 4200);
    expect(summary.spendTotal).toBe(1578.8);
    expect(summary.incomeTotal).toBe(4200);
    expect(summary.spend.map((s) => [s.category, s.amount, s.count])).toEqual([
      ["Housing", -1480, 1],
      ["Groceries", -86.4, 2],
      ["Transport", -12.4, 1],
    ]);
    expect(summary.income[0]).toMatchObject({
      category: "Salary",
      amount: 4200,
      count: 1,
    });
    expect(summary.transfer[0]).toMatchObject({
      category: "Transfers",
      amount: -200,
    });
  });

  it("sorts each group by size and shares that add up to the group", () => {
    const summary = summariseCategories(buckets, 1578.8, 4200);
    const spendAbs = summary.spend.map((s) => Math.abs(s.amount));
    expect(spendAbs).toEqual([...spendAbs].sort((a, b) => b - a));
    const share = summary.spend.reduce((sum, s) => sum + s.share, 0);
    expect(share).toBeCloseTo(1, 8);
    expect(summary.spend[0]!.share).toBeCloseTo(1480 / (1480 + 86.4 + 12.4), 8);
    expect(summary.income[0]!.share).toBe(1);
  });

  it("does not invent a spend total from the category nets", () => {
    const summary = summariseCategories(
      [{ category: "Groceries", amount: -40, count: 1, role: "spend" }],
      95,
      0,
    );
    expect(summary.spendTotal).toBe(95);
    expect(summary.spend[0]!.amount).toBe(-40);
  });

  it("gives every category in the month its own colour, stable for known names", () => {
    const colors = colorsForCategories([
      "Groceries",
      "Housing",
      "Transport",
      "Groceries",
    ]);
    expect(colors.get("Groceries")).toBe("#E85D4C");
    expect(new Set(colors.values()).size).toBe(3);
    expect(colorsForCategories(["Groceries"]).get("Groceries")).toBe(
      colors.get("Groceries"),
    );
  });
});
