import { describe, expect, it } from "vitest";
import {
  addMonths,
  cashRunwayMonths,
  currentMonth,
  loanPayment,
  monthlyDiscretionary,
  monthlyEssentials,
  monthlyEssentialsForMonth,
  monthlyIncome,
  monthlyNet,
  projectCashPath,
  runSpendScenario,
  type CashflowBook,
  type CashflowItem,
} from "../src/cashflow";
import { compareBigPurchase } from "../src/bigPurchase";
import { buildDemoCashflowBook } from "../src/demoCashflow";

describe("cashflow monthly totals", () => {
  it("sums demo book sensibly", () => {
    const book = buildDemoCashflowBook();
    expect(monthlyIncome(book.items)).toBeCloseTo(7200);
    expect(monthlyEssentials(book.items)).toBeGreaterThan(3000);
    expect(monthlyNet(book.items)).toBeGreaterThan(0);
  });

  it("runway divides cash by essentials", () => {
    expect(cashRunwayMonths(9000, 3000)).toBeCloseTo(3);
    expect(cashRunwayMonths(1000, 0)).toBe(99);
  });

  it("weekly run-rate rounds the total, not each line (2 × £10/wk = £86.67/mo)", () => {
    const gym = (id: string): CashflowItem => ({
      id,
      label: "Gym",
      kind: "discretionary",
      amount: 10,
      cadence: "weekly",
      person: "alex",
    });
    expect(monthlyDiscretionary([gym("a"), gym("b")])).toBe(86.67);
  });

  it("run-rate totals honour effectiveFrom / endsBefore for the month asked", () => {
    const ended: CashflowItem = {
      id: "old-mortgage",
      label: "Mortgage",
      kind: "bill",
      amount: 1850,
      cadence: "monthly",
      person: "joint",
      endsBefore: "2026-09",
    };
    const notYet: CashflowItem = {
      id: "new-mortgage",
      label: "Mortgage (new)",
      kind: "bill",
      amount: 1900,
      cadence: "monthly",
      person: "joint",
      effectiveFrom: "2027-01",
    };
    const live: CashflowItem = {
      id: "council",
      label: "Council tax",
      kind: "bill",
      amount: 200,
      cadence: "monthly",
      person: "joint",
    };
    const items = [ended, notYet, live];
    expect(monthlyEssentials(items, "2026-09")).toBe(200);
    expect(monthlyEssentials(items, "2026-08")).toBe(2050);
    expect(monthlyEssentials(items, "2027-01")).toBe(2100);
    // Header figure must agree with the first forecast month.
    expect(monthlyEssentials(items, "2026-09")).toBe(
      monthlyEssentialsForMonth(items, "2026-09"),
    );
    // Default month is the current one: a bill that ended long ago never counts.
    const longGone: CashflowItem = { ...ended, endsBefore: "2000-01" };
    expect(monthlyEssentials([longGone, live])).toBe(200);
    expect(monthlyNet([longGone, live])).toBe(-200);
  });
});

describe("projectCashPath", () => {
  it("grows balance when net positive", () => {
    const book: CashflowBook = {
      cashBalance: 1000,
      emergencyMonthsTarget: 3,
      items: [
        {
          id: "1",
          label: "Pay",
          kind: "income",
          amount: 3000,
          cadence: "monthly",
          person: "alex",
        },
        {
          id: "2",
          label: "Bills",
          kind: "bill",
          amount: 2000,
          cadence: "monthly",
          person: "joint",
        },
      ],
    };
    const path = projectCashPath({ book, months: 3, startMonth: "2026-01" });
    expect(path).toHaveLength(3);
    expect(path[0].balanceEnd).toBeCloseTo(2000);
    expect(path[2].balanceEnd).toBeCloseTo(4000);
  });

  it("applies annual scheduled expense in that calendar month only", () => {
    const book: CashflowBook = {
      cashBalance: 10_000,
      emergencyMonthsTarget: 3,
      items: [
        {
          id: "inc",
          label: "Pay",
          kind: "income",
          amount: 1000,
          cadence: "monthly",
          person: "alex",
        },
        {
          id: "hmrc",
          label: "HMRC",
          kind: "bill",
          amount: 5000,
          cadence: "annual",
          annualMonth: 1,
          person: "alex",
        },
      ],
    };
    const path = projectCashPath({ book, months: 3, startMonth: "2026-01" });
    // Jan: +1000 -5000 = -4000 → bal 6000
    expect(path[0].scheduledExpense).toBeCloseTo(5000);
    expect(path[0].balanceEnd).toBeCloseTo(6000);
    expect(path[0].events.some((e) => e.includes("HMRC"))).toBe(true);
    // Feb: +1000 only
    expect(path[1].scheduledExpense).toBe(0);
    expect(path[1].balanceEnd).toBeCloseTo(7000);
  });

  it("applies one-off future income in whenMonth", () => {
    const book: CashflowBook = {
      cashBalance: 1000,
      emergencyMonthsTarget: 3,
      items: [
        {
          id: "sale",
          label: "Share sale",
          kind: "income",
          amount: 12_000,
          cadence: "once",
          whenMonth: "2026-03",
          person: "alex",
        },
      ],
    };
    const path = projectCashPath({ book, months: 4, startMonth: "2026-01" });
    expect(path[0].scheduledIncome).toBe(0);
    expect(path[2].scheduledIncome).toBeCloseTo(12_000);
    expect(path[2].balanceEnd).toBeCloseTo(13_000);
  });

  it("applies monthly scheduled spikes from whenMonth onward, not run-rate", () => {
    const book: CashflowBook = {
      cashBalance: 500,
      emergencyMonthsTarget: 3,
      items: [
        {
          id: "storage",
          label: "Storage",
          kind: "bill",
          amount: 80,
          cadence: "monthly",
          whenMonth: "2026-02",
          person: "joint",
          notes: "on the 5th",
        },
      ],
    };
    const path = projectCashPath({ book, months: 3, startMonth: "2026-01" });
    expect(path[0].scheduledExpense).toBe(0);
    expect(path[0].essentials).toBe(0);
    expect(path[1].scheduledExpense).toBe(80);
    expect(path[2].scheduledExpense).toBe(80);
  });
});

describe("loanPayment", () => {
  it("zero rate is principal / term", () => {
    expect(loanPayment(1200, 0, 12)).toBeCloseTo(100);
  });
});

describe("financed purchase repayments", () => {
  const book: CashflowBook = {
    cashBalance: 10_000,
    emergencyMonthsTarget: 3,
    items: [
      {
        id: "pay",
        label: "Pay",
        kind: "income",
        amount: 3000,
        cadence: "monthly",
        person: "alex",
      },
      {
        id: "bills",
        label: "Bills",
        kind: "bill",
        amount: 2000,
        cadence: "monthly",
        person: "joint",
      },
    ],
  };

  it("projectCashPath stops a bounded recurring extra after its term", () => {
    // Balance is the opening figure for September, so every month is whole.
    const path = projectCashPath({
      book,
      months: 18,
      startMonth: "2026-09",
      asOf: "2026-08-31",
      recurringExtraFrom: { month: "2026-09", amount: 100, months: 12 },
    });
    expect(path[0].discretionary).toBe(100);
    expect(path[11].discretionary).toBe(100);
    expect(path[12].discretionary).toBe(0);
    expect(path[12].events).toEqual([]);
    // 18 × £1000 net − 12 × £100 repayments.
    expect(path[17].balanceEnd).toBe(10_000 + 18_000 - 1_200);
  });

  it("card / loan payments stop after termMonths, not at the horizon", () => {
    const start = currentMonth();
    const result = runSpendScenario(
      book,
      {
        label: "TV",
        amount: 1200,
        whenMonth: start,
        funding: "card",
        aprPct: 0,
        termMonths: 12,
      },
      18,
      { asOf: `${addMonths(start, -1)}-28` },
    );
    expect(result.monthlyPayment).toBe(100);
    expect(result.totalInterest).toBe(0);
    expect(result.cashPath).toHaveLength(18);
    // 12 repayments of £100, then nothing: 10 000 + 18 × 1 000 − 1 200.
    expect(result.cashPath[11].balance).toBe(10_000 + 12 * 1000 - 1200);
    expect(result.cashPath[12].balance).toBe(10_000 + 13 * 1000 - 1200);
    expect(result.cashPath[17].balance).toBe(10_000 + 18 * 1000 - 1200);
  });
});

describe("projectCashPath from a mid-month balance", () => {
  const book: CashflowBook = {
    cashBalance: 5_000,
    emergencyMonthsTarget: 3,
    items: [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 3_000,
        cadence: "monthly",
        person: "alex",
        notes: "bank-auto · recurring · key=salary · around the 15th · 6 hits",
      },
      {
        id: "groceries",
        label: "Groceries",
        kind: "bill",
        amount: 600,
        cadence: "monthly",
        person: "joint",
      },
    ],
  };

  it("adds only what is still to come in the month the balance was seen", () => {
    // 20 Sep: salary already in the balance, ten days of groceries left.
    const path = projectCashPath({
      book,
      months: 2,
      startMonth: "2026-09",
      asOf: "2026-09-20",
    });
    expect(path[0].income).toBe(0);
    expect(path[0].essentials).toBe(200);
    expect(path[0].balanceEnd).toBe(4_800);
    // October is a whole month again.
    expect(path[1].income).toBe(3_000);
    expect(path[1].balanceEnd).toBe(4_800 + 2_400);
  });

  it("counts the whole month when the balance predates it or salary is still due", () => {
    const whole = projectCashPath({
      book,
      months: 1,
      startMonth: "2026-09",
      asOf: "2026-08-31",
    });
    expect(whole[0].balanceEnd).toBe(5_000 + 2_400);
    const early = projectCashPath({
      book,
      months: 1,
      startMonth: "2026-09",
      asOf: "2026-09-10",
    });
    expect(early[0].income).toBe(3_000);
    expect(early[0].essentials).toBe(400);
  });
});

describe("runSpendScenario", () => {
  it("cash spend reduces runway by the purchase alone", () => {
    const book = buildDemoCashflowBook();
    const essentials = monthlyEssentials(book.items);
    const result = runSpendScenario(book, {
      label: "Holiday",
      amount: 5000,
      whenMonth: currentMonth(),
      funding: "cash",
    });
    expect(result.runwayMonthsAfter).toBeLessThan(result.runwayMonthsBefore);
    // Both sides are read at the end of the purchase month, so the gap is £5,000 of essentials.
    expect(result.runwayMonthsBefore - result.runwayMonthsAfter).toBeCloseTo(
      5000 / essentials,
      1,
    );
    expect(result.narrative.toLowerCase()).toContain("runway");
  });

  it("a purchase month already in the past is bought now, not dropped", () => {
    const book = buildDemoCashflowBook();
    const now = currentMonth();
    const past = runSpendScenario(book, {
      label: "Holiday",
      amount: 5000,
      whenMonth: addMonths(now, -1),
      funding: "cash",
    });
    const today = runSpendScenario(book, {
      label: "Holiday",
      amount: 5000,
      whenMonth: now,
      funding: "cash",
    });
    expect(past.cashPath[0].balance).toBe(today.cashPath[0].balance);
    expect(past.runwayMonthsAfter).toBeLessThan(past.runwayMonthsBefore);
  });

  it("buying nothing leaves runway unchanged", () => {
    const book = buildDemoCashflowBook();
    const result = runSpendScenario(book, {
      label: "Don't buy",
      amount: 0,
      whenMonth: currentMonth(),
      funding: "cash",
    });
    expect(result.runwayMonthsAfter).toBe(result.runwayMonthsBefore);
    expect(result.emergencyOkAfter).toBe(result.emergencyOkBefore);
  });
});

describe("compareBigPurchase", () => {
  it("returns four options and a recommendation", () => {
    const book = buildDemoCashflowBook();
    const cmp = compareBigPurchase(book, {
      label: "Car",
      amount: 10_000,
      whenMonth: "2026-09",
      delayMonths: 6,
      loanAprPct: 8,
      loanTermMonths: 36,
    });
    expect(cmp.options).toHaveLength(4);
    expect(cmp.recommendedId).not.toBeNull();
    expect(cmp.options.every((o) => o.result)).toBe(true);
  });
});
