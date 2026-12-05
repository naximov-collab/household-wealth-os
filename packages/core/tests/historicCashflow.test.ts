import { describe, expect, it } from "vitest";
import {
  historicDailyCashflow,
  historicMonthlyCashflow,
} from "../src/historicCashflow";
import type { BankTransaction } from "../src/banking";

describe("historicMonthlyCashflow", () => {
  it("groups by month with income, spend, and categories", () => {
    const txns: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-07-05",
        description: "ACME SALARY FPS",
        amount: 3000,
        category: "Salary",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-07-10",
        description: "TESCO",
        amount: -80,
        category: "Groceries",
      },
      {
        id: "3",
        accountId: "b",
        date: "2026-08-01",
        description: "ACME SALARY FPS",
        amount: 3000,
        category: "Salary",
      },
      {
        id: "4",
        accountId: "b",
        date: "2026-08-12",
        description: "NETFLIX",
        amount: -15,
        category: "Subscriptions",
      },
      {
        id: "5",
        accountId: "a",
        date: "2026-08-15",
        description: "TO POT",
        amount: -200,
        category: "Transfers",
      },
    ];

    const h = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    expect(h.monthCount).toBe(2);
    expect(h.months[0].month).toBe("2026-08");
    expect(h.months[0].income).toBe(3000);
    expect(h.months[0].spend).toBe(15);
    expect(h.months[0].transferOut).toBe(200);
    expect(h.months[0].net).toBe(2985);
    expect(h.months[1].month).toBe("2026-07");
    expect(h.months[1].spend).toBe(80);
    expect(h.avgIncome).toBe(3000);
  });

  it("a spend category with a refund stays a spend category", () => {
    const txns: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-08-02",
        description: "TESCO",
        amount: -50,
        category: "Groceries",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-08-03",
        description: "TESCO",
        amount: -30,
        category: "Groceries",
      },
      {
        id: "3",
        accountId: "a",
        date: "2026-08-04",
        description: "TESCO REFUND",
        amount: 10,
        category: "Groceries",
      },
      {
        id: "4",
        accountId: "a",
        date: "2026-08-05",
        description: "TO POT",
        amount: -200,
        category: "Transfers",
      },
    ];
    const h = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    const groceries = h.months[0].byCategory.find((c) => c.category === "Groceries");
    expect(groceries?.amount).toBe(-70);
    expect(groceries?.count).toBe(3);
    expect(groceries?.role).toBe("spend");
    const pot = h.months[0].byCategory.find((c) => c.category === "Transfers");
    expect(pot?.role).toBe("transfer");
    expect(h.months[0].spend).toBe(80);
    expect(h.months[0].income).toBe(10);
    expect(h.months[0].net).toBe(-70);
  });

  it("keeps Flex repayments out of spend", () => {
    const txns: BankTransaction[] = [
      {
        id: "s1",
        accountId: "monzo",
        date: "2026-08-02",
        description: "Deliveroo",
        amount: -12.4,
        category: "Eating out",
        monzoType: "Flex",
        notes: "Paid for by Flex",
        pot: "flex",
      },
      {
        id: "r1",
        accountId: "monzo",
        date: "2026-08-02",
        description: "Flex",
        amount: -80,
        category: "Transfers",
        monzoType: "Flex",
        notes: "Earlier payment towards Amazon",
        pot: "flex",
      },
    ];
    const h = historicMonthlyCashflow(txns);
    expect(h.months[0].spend).toBeCloseTo(12.4);
    expect(h.months[0].transferOut).toBe(0);
    expect(h.months[0].byCategory.some((c) => c.category === "Eating out")).toBe(
      true,
    );
    expect(h.months[0].byCategory.some((c) => c.category === "Transfers")).toBe(
      false,
    );
  });

  it("buckets one month by day and includes transfers in the day total", () => {
    const txns: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-08-05",
        description: "ACME SALARY FPS",
        amount: 3000,
        category: "Salary",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-08-05",
        description: "TESCO",
        amount: -80,
        category: "Groceries",
      },
      {
        id: "3",
        accountId: "a",
        date: "2026-08-12",
        description: "TO POT",
        amount: -200,
        category: "Transfers",
      },
      {
        id: "4",
        accountId: "a",
        date: "2026-08-15",
        description: "Household credit",
        amount: 15_000,
        category: "Transfers",
      },
      {
        id: "5",
        accountId: "a",
        date: "2026-08-15",
        description: "Shop",
        amount: -291,
        category: "Shopping",
      },
    ];
    const days = historicDailyCashflow(txns, "2026-08", { dedupeMonzo: false });
    expect(days).toHaveLength(3);
    expect(days[0].date).toBe("2026-08-05");
    expect(days[0].income).toBe(3000);
    expect(days[0].spend).toBe(80);
    expect(days[0].net).toBe(2920);
    expect(days[0].notable[0]?.description).toBe("ACME SALARY FPS");
    expect(days[1].net).toBe(-200);
    expect(days[1].txnCount).toBe(1);
    expect(days[2].date).toBe("2026-08-15");
    expect(days[2].income).toBe(15_000);
    expect(days[2].spend).toBe(291);
    expect(days[2].net).toBe(14_709);
    expect(days[2].notable[0]?.description).toBe("Household credit");
  });
});
