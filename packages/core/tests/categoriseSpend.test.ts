import { describe, expect, it } from "vitest";
import {
  averageMonthlyByCategory,
  categoriseAll,
  categoriseDescription,
  categoriseTransaction,
  recategoriseTransaction,
  suggestCashflowFromBank,
} from "../src/categoriseSpend";
import type { BankTransaction } from "../src/banking";

describe("categoriseDescription", () => {
  it("maps UK merchants", () => {
    expect(categoriseDescription("TESCO STORES 123", -40).category).toBe(
      "Groceries",
    );
    expect(categoriseDescription("NETFLIX.COM", -10).category).toBe(
      "Subscriptions",
    );
    expect(categoriseDescription("ACME SALARY FPS", 3000).category).toBe(
      "Salary",
    );
    expect(categoriseDescription("NATIONWIDE MORTGAGE", -1000).kind).toBe(
      "bill",
    );
  });

  it("does not treat family Monzo Income as salary income", () => {
    const t = categoriseTransaction({
      id: "1",
      accountId: "a",
      date: "2026-08-01",
      description: "SAM DOE · CHASE",
      amount: 1600,
      category: "Income",
    });
    expect(t.category).toBe("Transfers");
  });
});

describe("categoriseAll + averages", () => {
  const txns: BankTransaction[] = [
    {
      id: "1",
      accountId: "a",
      date: "2026-06-01",
      description: "TESCO",
      amount: -100,
    },
    {
      id: "2",
      accountId: "a",
      date: "2026-07-01",
      description: "TESCO",
      amount: -120,
    },
    {
      id: "3",
      accountId: "a",
      date: "2026-07-05",
      description: "NETFLIX",
      amount: -15,
    },
    {
      id: "4",
      accountId: "a",
      date: "2026-07-10",
      description: "SALARY",
      amount: 3000,
    },
  ];

  it("fills categories and averages", () => {
    const c = categoriseAll(txns, { force: true });
    expect(c.every((t) => t.category)).toBe(true);
    const rows = averageMonthlyByCategory(c);
    expect(rows.some((r) => r.category === "Groceries")).toBe(true);
  });

  it("suggests cashflow items tagged bank-auto", () => {
    const c = categoriseAll(txns, { force: true });
    const { items, added } = suggestCashflowFromBank(c, [], {
      skipCategories: ["Transfers"],
      minMonthly: 1,
    });
    expect(added).toBeGreaterThan(0);
    expect(items.every((i) => i.notes?.includes("bank-auto"))).toBe(true);
  });

  it("excludes internal transfers from cashflow income run-rate", () => {
    const messy: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-07-01",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Income",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-07-02",
        description: "SAM DOE",
        amount: 20000,
        category: "Income",
      },
      {
        id: "3",
        accountId: "a",
        date: "2026-07-03",
        description: "TESCO",
        amount: -80,
        category: "Groceries",
      },
      {
        id: "4",
        accountId: "a",
        date: "2026-06-01",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Income",
      },
      {
        id: "5",
        accountId: "a",
        date: "2026-06-03",
        description: "TESCO",
        amount: -90,
        category: "Groceries",
      },
    ];
    const { items } = suggestCashflowFromBank(messy, [], {
      minMonthly: 1,
      lookbackMonths: 12,
    });
    const income = items.filter((i) => i.kind === "income");
    // Only salary-like ~£4k/mo, not £24k family transfer
    expect(income.every((i) => i.category === "Salary")).toBe(true);
    expect(income.reduce((s, i) => s + i.amount, 0)).toBeLessThan(6000);
    const groceries = items.find((i) => i.category === "Groceries");
    expect(groceries).toBeTruthy();
    expect(groceries!.amount).toBeGreaterThan(50);
  });

  it("classifies Flex repayments as Transfers and Flex-card spend as the merchant", () => {
    const repay: BankTransaction = {
      id: "r1",
      accountId: "monzo",
      date: "2026-08-02",
      description: "Flex",
      amount: -80,
      category: "Tax",
      monzoType: "Flex",
      notes: "Earlier payment towards Amazon",
      pot: "flex",
    };
    const spend: BankTransaction = {
      id: "s1",
      accountId: "monzo",
      date: "2026-08-02",
      description: "Deliveroo · Flex",
      amount: -12.4,
      category: "Eating out",
      monzoType: "Flex",
      notes: "Paid for by Flex",
      pot: "flex",
    };
    expect(categoriseTransaction(repay).category).toBe("Transfers");
    expect(recategoriseTransaction(repay).category).toBe("Transfers");
    expect(categoriseTransaction(spend).category).toBe("Eating out");
    expect(recategoriseTransaction(spend).category).toBe("Eating out");

    const tesco: BankTransaction = {
      id: "g1",
      accountId: "monzo",
      date: "2026-08-03",
      description: "TESCO",
      amount: -90,
      category: "Groceries",
    };
    const { items } = suggestCashflowFromBank(
      [repay, spend, tesco],
      [],
      { minMonthly: 1, lookbackMonths: 12 },
    );
    expect(items.some((i) => i.category === "Transfers")).toBe(false);
    expect(items.some((i) => i.category === "Tax")).toBe(false);
    expect(items.some((i) => i.category === "Eating out")).toBe(true);
    expect(items.some((i) => i.category === "Groceries")).toBe(true);

    const rows = averageMonthlyByCategory([repay, spend, tesco]);
    expect(rows.some((r) => r.category === "Transfers")).toBe(false);
    expect(rows.some((r) => r.category === "Eating out")).toBe(true);
  });
});
