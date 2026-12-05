import { describe, expect, it } from "vitest";
import type { BankTransaction } from "../src/banking";
import {
  detectRecurringCashflow,
  isBankRecurringItem,
  syncRecurringCashflowFromBank,
  withoutRecurringTransactions,
} from "../src/recurringCashflow";
import { suggestCashflowFromBank } from "../src/categoriseSpend";
import { plannedEventsForMonth } from "../src/cashflowTimeline";
import type { CashflowItem } from "../src/cashflow";

function txn(
  partial: Partial<BankTransaction> &
    Pick<BankTransaction, "id" | "date" | "description" | "amount">,
): BankTransaction {
  return {
    accountId: "a",
    ...partial,
  };
}

describe("detectRecurringCashflow", () => {
  it("projects 3 monthly same-amount salary hits", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-25",
        description: "NWM PLC PAYROLL",
        amount: 4200,
        category: "Salary",
      }),
      txn({
        id: "2",
        date: "2026-02-25",
        description: "NWM PLC PAYROLL",
        amount: 4200,
        category: "Salary",
      }),
      txn({
        id: "3",
        date: "2026-03-25",
        description: "NWM PLC PAYROLL",
        amount: 4200.5,
        category: "Salary",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("monthly");
    expect(series[0]!.amount).toBeCloseTo(4200, 0);
    expect(series[0]!.direction).toBe("in");
    expect(series[0]!.typicalDay).toBe(25);
  });

  it("detects a weekly series when one payday slips Friday to Monday", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-02",
        description: "CHILDCARE LTD",
        amount: -180,
        category: "Childcare",
      }),
      txn({
        id: "2",
        date: "2026-01-09",
        description: "CHILDCARE LTD",
        amount: -180,
        category: "Childcare",
      }),
      txn({
        id: "3",
        date: "2026-01-19",
        description: "CHILDCARE LTD",
        amount: -180,
        category: "Childcare",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("weekly");
    expect(series[0]!.amount).toBe(180);
  });

  it("does not project only 2 occurrences", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1200,
        category: "Housing",
      }),
      txn({
        id: "2",
        date: "2026-02-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1200,
        category: "Housing",
      }),
    ];
    expect(detectRecurringCashflow(txns)).toEqual([]);
  });

  it("treats wandering day-of-month as monthly when amount and payee match", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-22",
        description: "NWM PLC PAYROLL",
        amount: 4100,
        category: "Salary",
      }),
      txn({
        id: "2",
        date: "2026-02-27",
        description: "NWM PLC PAYROLL",
        amount: 4100,
        category: "Salary",
      }),
      txn({
        id: "3",
        date: "2026-03-24",
        description: "NWM PLC PAYROLL",
        amount: 4100,
        category: "Salary",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("monthly");
    expect(series[0]!.amount).toBe(4100);
    expect(Math.abs(series[0]!.typicalDay - 24)).toBeLessThanOrEqual(5);
  });

  it("still detects when one month in a longer series is late", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-25",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Salary",
      }),
      txn({
        id: "2",
        date: "2026-02-25",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Salary",
      }),
      txn({
        id: "3",
        date: "2026-03-25",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Salary",
      }),
      txn({
        id: "4",
        date: "2026-05-02",
        description: "NWM PLC PAYROLL",
        amount: 4000,
        category: "Salary",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("monthly");
    expect(series[0]!.hitCount).toBe(4);
  });

  it("skips irregular timing even with similar amounts", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-05",
        description: "AMAZON MARKETPLACE",
        amount: -42.5,
        category: "Shopping",
      }),
      txn({
        id: "2",
        date: "2026-01-28",
        description: "AMAZON MARKETPLACE",
        amount: -42.5,
        category: "Shopping",
      }),
      txn({
        id: "3",
        date: "2026-03-12",
        description: "AMAZON MARKETPLACE",
        amount: -42.5,
        category: "Shopping",
      }),
    ];
    expect(detectRecurringCashflow(txns)).toEqual([]);
  });

  it("detects monthly pay when dates slip ~4 days around month-end", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-30",
        description: "NWM PLC PAYROLL",
        amount: 4200,
        category: "Salary",
      }),
      txn({
        id: "2",
        date: "2026-02-27",
        description: "NWM PLC PAYROLL",
        amount: 4200,
        category: "Salary",
      }),
      txn({
        id: "3",
        date: "2026-03-31",
        description: "NWM PLC PAYROLL",
        amount: 4200,
        category: "Salary",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("monthly");
    expect(series[0]!.amount).toBe(4200);
    expect(series[0]!.direction).toBe("in");
  });

  it("detects monthly pay when a weekend pushes one hit into the next month", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-28",
        description: "NWM PLC PAYROLL",
        amount: 3900,
        category: "Salary",
      }),
      txn({
        id: "2",
        date: "2026-03-02",
        description: "NWM PLC PAYROLL",
        amount: 3900,
        category: "Salary",
      }),
      txn({
        id: "3",
        date: "2026-03-30",
        description: "NWM PLC PAYROLL",
        amount: 3900,
        category: "Salary",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.interval).toBe("monthly");
    expect(series[0]!.amount).toBe(3900);
    expect(series[0]!.typicalDay).toBeGreaterThanOrEqual(25);
  });

  it("skips when amounts differ wildly", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-10",
        description: "TESCO STORES",
        amount: -80,
        category: "Groceries",
      }),
      txn({
        id: "2",
        date: "2026-02-10",
        description: "TESCO STORES",
        amount: -210,
        category: "Groceries",
      }),
      txn({
        id: "3",
        date: "2026-03-10",
        description: "TESCO STORES",
        amount: -45,
        category: "Groceries",
      }),
    ];
    expect(detectRecurringCashflow(txns)).toEqual([]);
  });

  it("projects a monthly mortgage with exact amounts", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-04-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1850,
        category: "Housing",
      }),
      txn({
        id: "2",
        date: "2026-05-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1850,
        category: "Housing",
      }),
      txn({
        id: "3",
        date: "2026-06-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1850,
        category: "Housing",
      }),
      txn({
        id: "4",
        date: "2026-07-01",
        description: "NATIONWIDE MORTGAGE",
        amount: -1850,
        category: "Housing",
      }),
    ];
    const series = detectRecurringCashflow(txns);
    expect(series).toHaveLength(1);
    expect(series[0]!.kind).toBe("bill");
    expect(series[0]!.amount).toBe(1850);
  });

  function monthly(
    description: string,
    amounts: number[],
    startMonth: number,
    opts?: { category?: string; day?: number; year?: number },
  ): BankTransaction[] {
    return amounts.map((amount, i) =>
      txn({
        id: `${description}-${i}`,
        date: `${opts?.year ?? 2026}-${String(startMonth + i).padStart(2, "0")}-${String(opts?.day ?? 3).padStart(2, "0")}`,
        description,
        amount,
        category: opts?.category ?? "Subscriptions",
      }),
    );
  }

  it("drops a series that stopped two cycles before the newest statement row", () => {
    const gym = monthly("CROYDON GYM CLUB", [-60.8, -60.8, -60.8], 1); // Jan–Mar
    const groceries = monthly("TESCO", [-80, -95, -70, -88, -90, -84, -79, -91], 1, {
      category: "Groceries",
    }); // keeps the statement running to August
    expect(detectRecurringCashflow([...gym, ...groceries])).toEqual([]);
    // Still current when the statement ends a month after the last hit.
    const recent = monthly("TESCO", [-80], 4, { category: "Groceries" });
    expect(detectRecurringCashflow([...gym, ...recent]).map((s) => s.label)).toEqual([
      "CROYDON GYM CLUB",
    ]);
  });

  it("follows a price rise instead of dropping the subscription", () => {
    const netflix = monthly("NETFLIX", [-10.99, -10.99, -10.99, -12.99, -12.99, -12.99], 1);
    const series = detectRecurringCashflow(netflix);
    expect(series).toHaveLength(1);
    expect(series[0]!.amount).toBe(12.99);
    expect(series[0]!.hitCount).toBe(6);
    // A bigger jump breaks the whole-run tolerance; the recent run still carries it.
    const energy = monthly("OCTOPUS ENERGY", [-120, -120, -120, -180, -180, -180], 1, {
      category: "Utilities",
    });
    const octopus = detectRecurringCashflow(energy);
    expect(octopus).toHaveLength(1);
    expect(octopus[0]!.amount).toBe(180);
    expect(octopus[0]!.hitCount).toBe(3);
  });

  it("matches Flex 'left to pay' lines to the merchant and labels them cleanly", () => {
    const flex = [
      ...monthly("Croydon Gym Club", [-60.8, -60.8], 1),
      ...monthly("Croydon Gym Club · £60.80 left to pay", [-60.8], 3),
      ...monthly("Croydon Gym Club · £30.40 left to pay", [-60.8], 4),
    ];
    const series = detectRecurringCashflow(flex);
    expect(series).toHaveLength(1);
    expect(series[0]!.label).toBe("Croydon Gym Club");
    expect(series[0]!.hitCount).toBe(4);
  });

  it("leaves recurring lines out of the category-average pool", () => {
    const salary = monthly("NWM PLC PAYROLL", [4200, 4200, 4200], 1, {
      category: "Salary",
      day: 25,
    });
    const coffee = monthly("PRET", [-4.5, -12, -8], 1, { category: "Eating out" });
    const rest = withoutRecurringTransactions([...salary, ...coffee]);
    expect(rest.map((t) => t.description)).toEqual(["PRET", "PRET", "PRET"]);
  });

  it("excludes transfers from recurring detection", () => {
    const txns = [
      txn({
        id: "1",
        date: "2026-01-15",
        description: "Transfer to savings",
        amount: -500,
        category: "Transfers",
      }),
      txn({
        id: "2",
        date: "2026-02-15",
        description: "Transfer to savings",
        amount: -500,
        category: "Transfers",
      }),
      txn({
        id: "3",
        date: "2026-03-15",
        description: "Transfer to savings",
        amount: -500,
        category: "Transfers",
      }),
    ];
    expect(detectRecurringCashflow(txns)).toEqual([]);
  });
});

describe("syncRecurringCashflowFromBank", () => {
  const salaryTxns = [
    txn({
      id: "1",
      date: "2026-01-25",
      description: "NWM PLC PAYROLL",
      amount: 4000,
      category: "Salary",
    }),
    txn({
      id: "2",
      date: "2026-02-25",
      description: "NWM PLC PAYROLL",
      amount: 4000,
      category: "Salary",
    }),
    txn({
      id: "3",
      date: "2026-03-25",
      description: "NWM PLC PAYROLL",
      amount: 4000,
      category: "Salary",
    }),
  ];

  it("is idempotent across re-runs", () => {
    const first = syncRecurringCashflowFromBank(salaryTxns, []);
    expect(first.changed).toBe(true);
    expect(first.added).toBe(1);
    expect(first.items.every(isBankRecurringItem)).toBe(true);

    const second = syncRecurringCashflowFromBank(salaryTxns, first.items);
    expect(second.changed).toBe(false);
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.id).toBe(first.items[0]!.id);
  });

  it("preserves manual items and surviving bank-auto averages on push", () => {
    const manual: CashflowItem = {
      id: "manual-1",
      label: "Gym",
      kind: "discretionary",
      amount: 40,
      cadence: "monthly",
      person: "alex",
    };
    const synced = syncRecurringCashflowFromBank(salaryTxns, [manual]);
    const pushed = suggestCashflowFromBank(salaryTxns, synced.items, {
      minMonthly: 1,
    });
    expect(pushed.items.some((i) => i.id === "manual-1")).toBe(true);
    expect(pushed.items.some(isBankRecurringItem)).toBe(true);
  });
});

describe("plannedEventsForMonth + recurring", () => {
  it("emits forecast day events only outside statement months", () => {
    const { items } = syncRecurringCashflowFromBank(
      [
        txn({
          id: "1",
          date: "2026-01-25",
          description: "NWM PLC PAYROLL",
          amount: 4000,
          category: "Salary",
        }),
        txn({
          id: "2",
          date: "2026-02-25",
          description: "NWM PLC PAYROLL",
          amount: 4000,
          category: "Salary",
        }),
        txn({
          id: "3",
          date: "2026-03-25",
          description: "NWM PLC PAYROLL",
          amount: 4000,
          category: "Salary",
        }),
      ],
      [],
    );
    const future = plannedEventsForMonth(items, "2026-08");
    expect(future).toHaveLength(1);
    expect(future[0]!.day).toBe(25);
    expect(future[0]!.amount).toBe(4000);
    expect(items[0]!.notes).toMatch(/around the 25th/);

    const covered = plannedEventsForMonth(
      items,
      "2026-03",
      new Set(["2026-03"]),
    );
    expect(covered).toEqual([]);
  });
});
