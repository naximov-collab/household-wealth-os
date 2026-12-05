/**
 * Replicas of the two production calendar bugs (day cell vs day sheet,
 * and inflated overall cash when scrolling back). These go through the
 * same categorise → historic rollup → timeline path the calendar uses.
 * They must fail on the unfixed model and pass only when the cause is fixed.
 * Proven against the old model: day-cell income 0, month In 0, August cash
 * 21500 (operating walk) instead of 6500.
 */
import { describe, expect, it } from "vitest";
import type { BankAccount, BankTransaction } from "../src/banking";
import {
  resolveLiquidSavings,
} from "../src/banking";
import { categoriseTransaction } from "../src/categoriseSpend";
import {
  historicDailyCashflow,
  historicMonthlyCashflow,
} from "../src/historicCashflow";
import {
  buildCashflowTimeline,
  calendarMonthTotals,
} from "../src/cashflowTimeline";

const TODAY = "2026-09-16";
const TODAY_MONTH = "2026-09";
const CREDIT = 15_000;
const DAY_SPEND = 291;

function importedAccount(balance: number, asOf: string): BankAccount {
  return {
    id: "monzo",
    label: "Current",
    type: "current",
    person: "joint",
    balance,
    includeInCashBuffer: true,
    asOf,
    source: "csv",
  };
}

/** Monzo "Income" credit that categorise treats as a household transfer. */
function householdCredit(id: string, date: string, amount = CREDIT): BankTransaction {
  return categoriseTransaction({
    id,
    accountId: "monzo",
    date,
    description: "SAM DOE",
    amount,
    category: "Income",
  });
}

function shop(id: string, date: string, amount = -DAY_SPEND): BankTransaction {
  return {
    id,
    accountId: "monzo",
    date,
    description: "Shop",
    amount,
    category: "Shopping",
  };
}

/** Same rule as the calendar day sheet: every statement line, sign = income. */
function daySheetIncome(txns: BankTransaction[], date: string): number {
  return txns
    .filter((t) => t.date.startsWith(date) && t.amount >= 0)
    .reduce((s, t) => s + t.amount, 0);
}

function daySheetSpend(txns: BankTransaction[], date: string): number {
  return txns
    .filter((t) => t.date.startsWith(date) && t.amount < 0)
    .reduce((s, t) => s + Math.abs(t.amount), 0);
}

function monthLedger(ym: string, credit = CREDIT, spend = 4_500): BankTransaction[] {
  return [
    householdCredit(`in-${ym}`, `${ym}-15`, credit),
    shop(`out-${ym}`, `${ym}-10`, -spend),
  ];
}

function operatingNet(income: number, spend: number): number {
  return income - spend;
}

describe("replica: historic credit on the 15th vs day cell and month In", () => {
  const credit = householdCredit("pay", "2026-09-15", CREDIT);
  const spend = shop("s", "2026-09-15");
  const txns = [credit, spend];

  it("classifies the Monzo Income credit as a transfer (how import stored it)", () => {
    expect(credit.category).toBe("Transfers");
    expect(credit.amount).toBe(CREDIT);
  });

  it("day sheet lists that credit as income (sign, not category)", () => {
    expect(daySheetIncome(txns, "2026-09-15")).toBe(CREDIT);
    expect(daySheetSpend(txns, "2026-09-15")).toBe(DAY_SPEND);
  });

  it("day cell includes the same credit the day sheet lists", () => {
    const days = historicDailyCashflow(txns, "2026-09", { dedupeMonzo: false });
    const cell = days.find((d) => d.date === "2026-09-15");
    expect(cell).toBeTruthy();
    expect(cell!.income).toBe(CREDIT);
    expect(cell!.spend).toBe(DAY_SPEND);
    expect(cell!.net).toBe(CREDIT - DAY_SPEND);
  });

  it("calendar month In includes that credit", () => {
    const hist = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    expect(hist.months[0]?.income).toBe(0);
    expect(hist.months[0]?.transferIn).toBe(CREDIT);
    const months = buildCashflowTimeline({
      historicMonths: hist.months,
      items: [],
      horizonMonths: 0,
      today: TODAY_MONTH,
      todayDate: TODAY,
    });
    const sep = months.find((m) => m.month === "2026-09");
    expect(sep).toBeTruthy();
    expect(calendarMonthTotals(sep!).income).toBe(CREDIT);
    expect(calendarMonthTotals(sep!).spend).toBe(DAY_SPEND);
    expect(calendarMonthTotals(sep!).net).toBe(CREDIT - DAY_SPEND);
  });
});

describe("replica: today-dated manual cash + import must not inflate past months", () => {
  const monthsBack = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];
  const txns = monthsBack.flatMap((ym) => monthLedger(ym));
  const imported = [importedAccount(90_000, TODAY)];
  const manualToday = 17_000;

  function timelineFrom(
    baseline: number | null,
    asOf: string | null,
  ) {
    const hist = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    return buildCashflowTimeline({
      historicMonths: hist.months,
      items: [],
      horizonMonths: 0,
      today: TODAY_MONTH,
      todayDate: TODAY,
      savingsBaseline: baseline,
      savingsAsOf: asOf,
    });
  }

  it("keeps a today-dated manual figure (import must not replace or add it)", () => {
    const obs = resolveLiquidSavings(manualToday, imported, TODAY);
    expect(obs.baseline).toBe(manualToday);
    expect(obs.asOf).toBe(TODAY);
    expect(obs.baseline).not.toBe(90_000);
    expect((obs.baseline ?? 0) + 90_000).not.toBe(obs.baseline);
  });

  it("today overall cash stays on the typed figure", () => {
    const obs = resolveLiquidSavings(manualToday, imported, TODAY);
    const months = timelineFrom(obs.baseline, obs.asOf);
    expect(months.find((m) => m.month === "2026-09")?.overallTotal).toBe(
      manualToday,
    );
  });

  it("scrolling back does not follow the operating-net walk (the inflate)", () => {
    const obs = resolveLiquidSavings(manualToday, imported, TODAY);
    const months = timelineFrom(obs.baseline, obs.asOf);
    const hist = historicMonthlyCashflow(txns, { dedupeMonzo: false });
    const byMonth = new Map(hist.months.map((m) => [m.month, m]));

    // Bug: walk operating net (income − spend, transfers left out). Each
    // month looks like a large outflow, so past cash = today + those outflows.
    let inflated = manualToday;
    let correct = manualToday;
    const order = ["2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2026-04"];
    expect(months.find((m) => m.month === "2026-09")?.overallTotal).toBe(
      manualToday,
    );
    for (let i = 1; i < order.length; i++) {
      const newer = byMonth.get(order[i - 1]!)!;
      inflated -= operatingNet(newer.income, newer.spend);
      correct -= newer.net + newer.transferIn - newer.transferOut;
      const got = months.find((m) => m.month === order[i])?.overallTotal;
      expect(got).toBe(correct);
      expect(got).not.toBe(inflated);
      expect(inflated).toBeGreaterThan(manualToday);
      expect(got ?? 0).toBeLessThan(manualToday);
    }
    // Excluded credits turn every month into a large outflow; the false walk
    // adds those outflows all the way back.
    expect(inflated).toBeGreaterThan(manualToday + 20_000);
  });
});

describe("replica: baseline sources (no date “correction” of a today figure)", () => {
  const imported = [importedAccount(90_000, TODAY)];

  it("manual only uses the typed figure dated today", () => {
    expect(resolveLiquidSavings(17_000, [], TODAY)).toEqual({
      baseline: 17_000,
      asOf: TODAY,
    });
  });

  it("import only uses the account buffer", () => {
    expect(resolveLiquidSavings(0, imported)).toEqual({
      baseline: 90_000,
      asOf: TODAY,
    });
  });

  it("import then later manual keeps the later typed figure", () => {
    expect(resolveLiquidSavings(17_000, imported, TODAY)).toEqual({
      baseline: 17_000,
      asOf: TODAY,
    });
  });

  it("import then earlier-dated manual still keeps the typed figure", () => {
    expect(resolveLiquidSavings(17_000, imported, "2026-08-01")).toEqual({
      baseline: 17_000,
      asOf: "2026-08-01",
    });
  });

  it("undated typed figure is today — that date is correct, not a bug", () => {
    expect(resolveLiquidSavings(17_000, imported)).toEqual({
      baseline: 17_000,
      asOf: null,
    });
  });
});
