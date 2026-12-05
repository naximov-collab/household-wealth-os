import { describe, expect, it } from "vitest";
import type { CashflowItem } from "../src/cashflow";
import { scheduledHitInMonth } from "../src/cashflow";
import {
  expectedMonthFlow,
  plannedEventsForMonth,
} from "../src/cashflowTimeline";
import type { HistoricMonthRow } from "../src/historicCashflow";
import {
  historicStatementMonths,
  isActivePlannedItem,
  partialCoverageDay,
  retirePlannedAgainstHistoric,
  statementCoverageCut,
} from "../src/plannedOverride";

function onceSpend(whenMonth: string, amount = 1000): CashflowItem {
  return {
    id: "plan-dec",
    label: "Holiday",
    kind: "discretionary",
    amount,
    cadence: "once",
    whenMonth,
    person: "joint",
    notes: `${whenMonth}-01`,
  };
}

function annualJan(amount = 4800): CashflowItem {
  return {
    id: "plan-hmrc",
    label: "HMRC",
    kind: "bill",
    amount,
    cadence: "annual",
    annualMonth: 1,
    person: "alex",
  };
}

function hist(
  month: string,
  income: number,
  spend: number,
  transferOut = 0,
): HistoricMonthRow {
  return {
    month,
    income,
    spend,
    net: income - spend,
    transferIn: 0,
    transferOut,
    txnCount: income || spend || transferOut ? 3 : 0,
    byCategory: [],
    transactionIds: [],
  };
}

describe("historicStatementMonths", () => {
  it("covers months with real income or spend, not transfer-only", () => {
    expect(
      historicStatementMonths([
        hist("2026-12", 0, 2400),
        hist("2026-11", 3200, 0),
        hist("2026-10", 0, 0, 900),
      ]),
    ).toEqual(["2026-12", "2026-11"]);
  });
});

describe("retirePlannedAgainstHistoric", () => {
  it("stamps a once plan when that month has statement actuals", () => {
    const item = onceSpend("2026-12");
    const first = retirePlannedAgainstHistoric([item], ["2026-12"]);
    expect(first.changed).toBe(true);
    expect(first.items[0].supersededMonths).toEqual(["2026-12"]);
    expect(scheduledHitInMonth(first.items[0], "2026-12")).toEqual({
      income: 0,
      expense: 0,
    });
    expect(isActivePlannedItem(first.items[0])).toBe(false);

    const again = retirePlannedAgainstHistoric(first.items, ["2026-12"]);
    expect(again.changed).toBe(false);
    expect(again.items[0].supersededMonths).toEqual(["2026-12"]);
  });

  it("does not stamp from a transfer-only month", () => {
    const covered = historicStatementMonths([hist("2026-12", 0, 0, 500)]);
    const { changed, items } = retirePlannedAgainstHistoric(
      [onceSpend("2026-12")],
      covered,
    );
    expect(covered).toEqual([]);
    expect(changed).toBe(false);
    expect(items[0].supersededMonths).toBeUndefined();
    expect(scheduledHitInMonth(items[0], "2026-12").expense).toBe(1000);
  });

  it("retires one annual year and leaves the next year live", () => {
    const { items } = retirePlannedAgainstHistoric(
      [annualJan()],
      ["2026-01", "2026-02"],
    );
    expect(items[0].supersededMonths).toEqual(["2026-01"]);
    expect(scheduledHitInMonth(items[0], "2026-01")).toEqual({
      income: 0,
      expense: 0,
    });
    expect(scheduledHitInMonth(items[0], "2027-01").expense).toBe(4800);
    expect(isActivePlannedItem(items[0])).toBe(true);
  });

  it("stamps each covered month for a monthly plan and keeps later months live", () => {
    const monthly: CashflowItem = {
      id: "rent",
      label: "Storage",
      kind: "bill",
      amount: 80,
      cadence: "monthly",
      whenMonth: "2026-06",
      person: "joint",
      notes: "on the 12th",
    };
    const { items } = retirePlannedAgainstHistoric(
      [monthly],
      ["2026-05", "2026-06", "2026-07"],
    );
    expect(items[0].supersededMonths).toEqual(["2026-06", "2026-07"]);
    expect(scheduledHitInMonth(items[0], "2026-06")).toEqual({
      income: 0,
      expense: 0,
    });
    expect(scheduledHitInMonth(items[0], "2026-08").expense).toBe(80);
    expect(isActivePlannedItem(items[0])).toBe(true);
  });

  it("never drops a stamp when coverage later looks empty", () => {
    const retired = retirePlannedAgainstHistoric(
      [onceSpend("2026-12")],
      ["2026-12"],
    );
    const recategorised = retirePlannedAgainstHistoric(retired.items, []);
    expect(recategorised.items[0].supersededMonths).toEqual(["2026-12"]);
    expect(isActivePlannedItem(recategorised.items[0])).toBe(false);
  });
});

describe("planned display vs historic coverage", () => {
  it("hides calendar and forecast spikes for a covered month without a stamp", () => {
    const items = [onceSpend("2026-12")];
    const covered = new Set(["2026-12"]);
    expect(plannedEventsForMonth(items, "2026-12", covered)).toEqual([]);
    expect(expectedMonthFlow(items, "2026-12", covered).scheduledExpense).toBe(
      0,
    );
    expect(plannedEventsForMonth(items, "2026-12")[0]?.amount).toBe(-1000);
  });
});

describe("statement that stops part-way through the month", () => {
  const covered = new Set(["2026-09"]);
  const cut = "2026-09-02";
  const salary: CashflowItem = {
    id: "plan-salary",
    label: "Bonus",
    kind: "income",
    amount: 3000,
    cadence: "once",
    whenMonth: "2026-09",
    person: "alex",
    notes: "2026-09-15",
  };
  const rent: CashflowItem = {
    id: "plan-rent",
    label: "Rent",
    kind: "bill",
    amount: 1200,
    cadence: "once",
    whenMonth: "2026-09",
    person: "joint",
    notes: "2026-09-01",
  };
  const undated: CashflowItem = {
    id: "plan-undated",
    label: "Car service",
    kind: "discretionary",
    amount: 400,
    cadence: "once",
    whenMonth: "2026-09",
    person: "joint",
  };

  it("reads the cut from the newest statement row of a covered month", () => {
    const rows = [
      { ...hist("2026-08", 5000, 3000), lastDate: "2026-08-31" },
      { ...hist("2026-09", 0, 1400), lastDate: "2026-09-02" },
      { ...hist("2026-10", 0, 0, 200), lastDate: "2026-10-01" },
    ];
    expect(statementCoverageCut(rows)).toBe("2026-09-02");
    expect(partialCoverageDay("2026-09", "2026-09-02")).toBe(2);
    expect(partialCoverageDay("2026-09", "2026-09-30")).toBeNull();
    expect(partialCoverageDay("2026-08", "2026-09-02")).toBeNull();
  });

  it("keeps plans due after the last statement row on the calendar", () => {
    const events = plannedEventsForMonth([rent, salary, undated], "2026-09", covered, cut);
    expect(events.map((e) => [e.id, e.day])).toEqual([
      ["plan-salary", 15],
      ["plan-undated", 3],
    ]);
  });

  it("counts only the later spikes in the month forecast", () => {
    const flow = expectedMonthFlow([rent, salary, undated], "2026-09", covered, cut);
    expect(flow.scheduledIncome).toBe(3000);
    expect(flow.scheduledExpense).toBe(400);
    // Without a cut the whole month is treated as covered: no spikes at all.
    expect(expectedMonthFlow([rent, salary, undated], "2026-09", covered).scheduledIncome).toBe(0);
  });

  it("stamps only the plans the statement has already passed", () => {
    const { items, changed } = retirePlannedAgainstHistoric(
      [rent, salary, undated],
      ["2026-09"],
      cut,
    );
    expect(changed).toBe(true);
    expect(items.find((i) => i.id === "plan-rent")?.supersededMonths).toEqual(["2026-09"]);
    expect(items.find((i) => i.id === "plan-salary")?.supersededMonths).toBeUndefined();
    expect(items.find((i) => i.id === "plan-undated")?.supersededMonths).toBeUndefined();
    expect(isActivePlannedItem(items.find((i) => i.id === "plan-salary")!)).toBe(true);
  });

  it("stamps everything once the statement reaches the month end", () => {
    const { items } = retirePlannedAgainstHistoric(
      [rent, salary, undated],
      ["2026-09"],
      "2026-09-30",
    );
    expect(items.every((i) => i.supersededMonths?.includes("2026-09"))).toBe(true);
  });
});
