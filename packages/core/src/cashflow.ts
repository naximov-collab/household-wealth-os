/**
 * M7 Cashflow — regular income/spend + scheduled future events + runway.
 * Pure functions only.
 */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

/**
 * How often money moves:
 * - monthly / weekly: regular recurring (weekly converted to monthly average),
 *   unless `whenMonth` is set → dated calendar spike from that month onward
 *   (Add to forecast · Every month). Day-of-month lives in `notes`.
 * - annual: if `annualMonth` set → full amount in that calendar month each year;
 *           else → smoothed as amount/12 into every month (average run-rate)
 * - once: single hit in `whenMonth` (YYYY-MM)
 */
export type CashflowCadence = "monthly" | "weekly" | "annual" | "once";

export type CashflowKind = "income" | "bill" | "discretionary";

export interface CashflowItem {
  id: string;
  label: string;
  kind: CashflowKind;
  /** Positive amount; sign applied by kind */
  amount: number;
  cadence: CashflowCadence;
  person: PersonId;
  category?: string;
  /**
   * once: YYYY-MM when it hits.
   * monthly (scheduled): first month the spike runs; every month ≥ this.
   */
  whenMonth?: string;
  /**
   * annual scheduled: calendar month 1–12 (e.g. 1 = January HMRC).
   * When set, amount is NOT smoothed — full hit that month each year.
   */
  annualMonth?: number;
  notes?: string;
  /**
   * YYYY-MM months where historic statement actuals superseded this plan.
   * Kept for audit — never cleared on re-upload.
   */
  supersededMonths?: string[];
  /**
   * First YYYY-MM this plan applies (annual / bank-auto splits).
   * Monthly scheduled items use `whenMonth` instead.
   */
  effectiveFrom?: string;
  /**
   * Exclusive end — no hits from this month onward (split tail / delete forward).
   */
  endsBefore?: string;
}

export interface CashflowBook {
  /** Liquid cash buffer available now */
  cashBalance: number;
  /**
   * Local calendar day (YYYY-MM-DD) the cash figure was typed or copied
   * from accounts. Missing on older books — dated account balances then win.
   */
  cashBalanceAsOf?: string;
  /** Months of essentials to keep as emergency fund */
  emergencyMonthsTarget: number;
  items: CashflowItem[];
}

export interface MonthlyFlow {
  month: string; // YYYY-MM
  /** All income that month (regular + scheduled) */
  income: number;
  /** Essential bills that month (regular + scheduled bills) */
  essentials: number;
  /** Discretionary + other scheduled outflows */
  discretionary: number;
  /** One-off / annual-in-month income only */
  scheduledIncome: number;
  /** One-off / annual-in-month expenses only */
  scheduledExpense: number;
  net: number;
  balanceEnd: number;
  /** Labels of scheduled events hitting this month */
  events: string[];
}

export interface ScenarioInput {
  label: string;
  amount: number;
  whenMonth: string;
  funding: "cash" | "card" | "loan" | "delay";
  delayMonths?: number;
  aprPct?: number;
  termMonths?: number;
  category?: string;
}

export interface ScenarioResult {
  narrative: string;
  cashPath: { month: string; balance: number }[];
  runwayMonthsBefore: number;
  runwayMonthsAfter: number;
  emergencyOkBefore: boolean;
  emergencyOkAfter: boolean;
  totalInterest: number;
  monthlyPayment: number;
  funding: ScenarioInput["funding"];
  label: string;
}

/** Regular = contributes to every-month run-rate (not a dated spike). */
export function isRegularItem(item: CashflowItem): boolean {
  if (item.cadence === "once") return false;
  if (item.cadence === "annual" && item.annualMonth != null) return false;
  // Monthly/weekly with whenMonth = calendar plan (not run-rate / bank-auto).
  if (
    (item.cadence === "monthly" || item.cadence === "weekly") &&
    item.whenMonth &&
    /^\d{4}-\d{2}$/.test(item.whenMonth)
  ) {
    return false;
  }
  return true;
}

/** Scheduled = dated future (once / annual spike / monthly plan). */
export function isScheduledItem(item: CashflowItem): boolean {
  return !isRegularItem(item);
}

/** Monthly average for regular items only (for runway / cards). */
function regularMonthlyAmount(item: CashflowItem): number {
  if (!isRegularItem(item) || item.amount <= 0) return 0;
  switch (item.cadence) {
    case "monthly":
      return item.amount;
    case "weekly":
      return (item.amount * 52) / 12;
    case "annual":
      return item.amount / 12;
    default:
      return 0;
  }
}

/** Run-rate for `month` (default: now) — bounded plans count only while active. */
export function monthlyIncome(
  items: CashflowItem[],
  month: string = currentMonth(),
): number {
  return monthlyIncomeForMonth(items, month);
}

export function monthlyEssentials(
  items: CashflowItem[],
  month: string = currentMonth(),
): number {
  return monthlyEssentialsForMonth(items, month);
}

export function monthlyDiscretionary(
  items: CashflowItem[],
  month: string = currentMonth(),
): number {
  return monthlyDiscretionaryForMonth(items, month);
}

export function monthlyNet(
  items: CashflowItem[],
  month: string = currentMonth(),
): number {
  return round2(
    monthlyIncome(items, month) -
      monthlyEssentials(items, month) -
      monthlyDiscretionary(items, month),
  );
}

export function cashRunwayMonths(
  cashBalance: number,
  essentialsPerMonth: number,
): number {
  if (essentialsPerMonth <= 0) return cashBalance > 0 ? 99 : 0;
  return round2(cashBalance / essentialsPerMonth);
}

export function emergencyFundTarget(
  essentialsPerMonth: number,
  months: number,
): number {
  return round2(essentialsPerMonth * Math.max(0, months));
}

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  const yy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthNumber(ym: string): number {
  return Number(ym.split("-")[1]);
}

/**
 * Amount hitting a given YYYY-MM from a scheduled item (0 if none).
 * Income returned positive; expenses positive as outflow magnitude.
 */
export function scheduledHitInMonth(
  item: CashflowItem,
  month: string,
): { income: number; expense: number; label?: string } {
  if (!isScheduledItem(item) || item.amount <= 0) {
    return { income: 0, expense: 0 };
  }
  if (!itemActiveInMonth(item, month)) {
    return { income: 0, expense: 0 };
  }
  if (item.supersededMonths?.includes(month)) {
    return { income: 0, expense: 0 };
  }

  let hits = false;
  if (item.cadence === "once" && item.whenMonth) {
    hits = item.whenMonth === month;
  } else if (
    item.cadence === "monthly" &&
    item.whenMonth &&
    /^\d{4}-\d{2}$/.test(item.whenMonth)
  ) {
    hits = month >= item.whenMonth;
  } else if (
    item.cadence === "annual" &&
    item.annualMonth != null &&
    item.annualMonth >= 1 &&
    item.annualMonth <= 12
  ) {
    hits = monthNumber(month) === item.annualMonth;
  }

  if (!hits) return { income: 0, expense: 0 };

  if (item.kind === "income") {
    return { income: item.amount, expense: 0, label: item.label };
  }
  return { income: 0, expense: item.amount, label: item.label };
}

export function cashToNetWorthLine(
  cashBalance: number,
  asOf: string,
  person: PersonId = "joint",
): NetWorthLine | null {
  if (cashBalance <= 0) return null;
  return {
    id: "cashflow-cash-buffer",
    moduleId: "cashflow",
    label: "Cash & instant access",
    person,
    assetValue: gbp(cashBalance),
    liabilityValue: gbp(0),
    liquidity: "daily",
    asOf,
    confidence: "high",
  };
}

export function newCashflowItemId(): string {
  return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyCashflowBook(): CashflowBook {
  return {
    cashBalance: 0,
    emergencyMonthsTarget: 3,
    items: [],
  };
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Inclusive plan start (YYYY-MM) for scheduled + bounded regular items. */
export function plannedStartMonth(item: CashflowItem): string {
  if (item.whenMonth && /^\d{4}-\d{2}$/.test(item.whenMonth)) return item.whenMonth;
  if (item.effectiveFrom && /^\d{4}-\d{2}$/.test(item.effectiveFrom)) {
    return item.effectiveFrom;
  }
  if (item.cadence === "annual" && item.annualMonth != null) {
    return `0000-${String(item.annualMonth).padStart(2, "0")}`;
  }
  return "0000-01";
}

/** Whether a plan contributes in YYYY-MM (bounds only — not supersede). */
/**
 * Due day written in the notes ("2026-09-15", "on the 15th", "around the 1st").
 * Null when the plan carries no day.
 */
export function plannedDayInMonth(
  item: CashflowItem,
  month: string,
): number | null {
  const notes = item.notes ?? "";
  const iso = notes.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso && iso[1].startsWith(month)) {
    return Number(iso[1].slice(8, 10));
  }
  const nth = notes.match(
    /\b(?:on|around)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i,
  );
  if (nth) return Number(nth[1]);
  return null;
}

/** Local calendar date YYYY-MM-DD, consistent with `currentMonth()`. */
export function currentDate(): string {
  const d = new Date();
  return `${currentMonth()}-${String(d.getDate()).padStart(2, "0")}`;
}

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return 0;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function itemActiveInMonth(item: CashflowItem, month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  if (month < plannedStartMonth(item)) return false;
  if (item.endsBefore && month >= item.endsBefore) return false;
  return true;
}

export function regularMonthlyAmountForMonth(
  item: CashflowItem,
  month: string,
): number {
  if (!isRegularItem(item) || !itemActiveInMonth(item, month)) return 0;
  return regularMonthlyAmount(item);
}

export function monthlyIncomeForMonth(
  items: CashflowItem[],
  month: string,
): number {
  return round2(
    items
      .filter((i) => i.kind === "income")
      .reduce((s, i) => s + regularMonthlyAmountForMonth(i, month), 0),
  );
}

export function monthlyEssentialsForMonth(
  items: CashflowItem[],
  month: string,
): number {
  return round2(
    items
      .filter((i) => i.kind === "bill")
      .reduce((s, i) => s + regularMonthlyAmountForMonth(i, month), 0),
  );
}

export function monthlyDiscretionaryForMonth(
  items: CashflowItem[],
  month: string,
): number {
  return round2(
    items
      .filter((i) => i.kind === "discretionary")
      .reduce((s, i) => s + regularMonthlyAmountForMonth(i, month), 0),
  );
}

export * from "./cashflowProjection";
