import { describe, expect, it } from "vitest";
import {
  categorySpendDelta,
  categorySpendOverTime,
} from "../src/categorySpend";
import { historicMonthlyCashflow } from "../src/historicCashflow";
import type { BankTransaction } from "../src/banking";

describe("categorySpendOverTime", () => {
  const txns: BankTransaction[] = [
    {
      id: "1",
      accountId: "a",
      date: "2026-06-05",
      description: "TESCO",
      amount: -100,
      category: "Groceries",
    },
    {
      id: "2",
      accountId: "a",
      date: "2026-06-08",
      description: "NETFLIX",
      amount: -10,
      category: "Subscriptions",
    },
    {
      id: "3",
      accountId: "a",
      date: "2026-07-05",
      description: "TESCO",
      amount: -120,
      category: "Groceries",
    },
    {
      id: "4",
      accountId: "a",
      date: "2026-07-08",
      description: "NETFLIX",
      amount: -10,
      category: "Subscriptions",
    },
    {
      id: "5",
      accountId: "a",
      date: "2026-07-12",
      description: "UBER",
      amount: -25,
      category: "Transport",
    },
    {
      id: "6",
      accountId: "a",
      date: "2026-06-01",
      description: "SALARY",
      amount: 3000,
      category: "Salary",
    },
  ];

  it("ranks spend categories and builds ascending month series", () => {
    const summary = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    const series = categorySpendOverTime(summary.months, { topN: 3 });
    expect(series.months).toEqual(["2026-06", "2026-07"]);
    expect(series.categories[0]).toBe("Groceries");
    expect(series.categories).toContain("Subscriptions");
    const gIdx = series.categories.indexOf("Groceries");
    expect(series.values[gIdx]).toEqual([100, 120]);
    expect(series.categoryTotals[gIdx]).toBe(220);
  });

  it("forces an included category into the matrix", () => {
    const summary = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    const series = categorySpendOverTime(summary.months, {
      topN: 1,
      include: "Transport",
    });
    expect(series.categories).toContain("Transport");
    expect(series.categories).toContain("Groceries");
    const tIdx = series.categories.indexOf("Transport");
    expect(series.values[tIdx]).toEqual([0, 25]);
  });

  it("reports month-over-month delta", () => {
    const summary = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    const series = categorySpendOverTime(summary.months, { topN: 5 });
    const d = categorySpendDelta(series, "Groceries", "2026-07");
    expect(d).toEqual({ current: 120, prior: 100, delta: 20 });
  });
});
