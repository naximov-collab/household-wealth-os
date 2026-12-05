/**
 * Retire planned (forecast) events once a month has historic statement actuals.
 * Historic stays historic; forecast stays run-rate + remaining plans.
 */

import {
  isScheduledItem,
  itemActiveInMonth,
  plannedDayInMonth,
  scheduledHitInMonth,
  type CashflowItem,
} from "./cashflow";
import type { HistoricMonthRow } from "./historicCashflow";

/** Month has real spend or income — not transfer-only / Flex-repay noise. */
export function historicMonthHasStatement(
  month: Pick<HistoricMonthRow, "income" | "spend">,
): boolean {
  return month.income > 0 || month.spend > 0;
}

export function historicStatementMonths(
  months: readonly Pick<HistoricMonthRow, "month" | "income" | "spend">[],
): string[] {
  return months
    .filter(historicMonthHasStatement)
    .map((m) => m.month)
    .filter((ym) => /^\d{4}-\d{2}$/.test(ym));
}

/**
 * Newest statement row across the covered months (YYYY-MM-DD). The month it
 * falls in is only covered up to that day; plans due later are still live.
 */
export function statementCoverageCut(
  months: readonly Pick<HistoricMonthRow, "month" | "income" | "spend" | "lastDate">[],
): string | null {
  let cut: string | null = null;
  for (const m of months) {
    if (!historicMonthHasStatement(m)) continue;
    const d = m.lastDate;
    if (d && /^\d{4}-\d{2}-\d{2}/.test(d) && (cut == null || d > cut)) {
      cut = d.slice(0, 10);
    }
  }
  return cut;
}

function daysIn(ym: string): number {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  if (!Number.isFinite(y) || !Number.isFinite(m)) return 0;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Last covered day when `cut` falls inside `month` and leaves days after it;
 * null when the month is covered end to end (or the cut is elsewhere).
 */
export function partialCoverageDay(
  month: string,
  cut?: string | null,
): number | null {
  if (!cut || !cut.startsWith(month)) return null;
  const day = Number(cut.slice(8, 10));
  const last = daysIn(month);
  return Number.isFinite(day) && day >= 1 && day < last ? day : null;
}

/**
 * A plan is superseded once statement actuals cover its slot: any stamped
 * month, a fully covered month, or — in the month the statement stops
 * part-way through — a due day on or before the last statement row. Plans
 * with no due day stay live until the month is covered end to end.
 */
export function planSupersededInMonth(
  item: CashflowItem,
  month: string,
  coveredMonths?: ReadonlySet<string>,
  cut?: string | null,
): boolean {
  if (item.supersededMonths?.includes(month)) return true;
  if (coveredMonths?.has(month) !== true) return false;
  const cutDay = partialCoverageDay(month, cut);
  if (cutDay == null) return true;
  const due = plannedDayInMonth(item, month);
  return due != null && due <= cutDay;
}

/** Still a live plan on Forecast (annual stays; once drops when its month is retired). */
export function isActivePlannedItem(item: CashflowItem): boolean {
  if (!isScheduledItem(item)) return false;
  if (item.cadence === "once" && item.whenMonth) {
    return !item.supersededMonths?.includes(item.whenMonth);
  }
  return true;
}

function monthsHitByItem(
  item: CashflowItem,
  covered: ReadonlySet<string>,
  cut?: string | null,
): string[] {
  if (!isScheduledItem(item)) return [];
  const out: string[] = [];
  for (const ym of covered) {
    if (!itemActiveInMonth(item, ym)) continue;
    const hit = scheduledHitInMonth(item, ym);
    if (hit.income <= 0 && hit.expense <= 0) continue;
    // Statement stops part-way: only plans due by that day have been seen.
    if (!planSupersededInMonth({ ...item, supersededMonths: [] }, ym, covered, cut)) {
      continue;
    }
    out.push(ym);
  }
  return out;
}

function unionMonths(existing: string[] | undefined, add: string[]): string[] {
  const set = new Set(existing ?? []);
  for (const m of add) set.add(m);
  return [...set].sort();
}

/**
 * Stamp covered months onto planned items. Never clears a stamp (re-upload
 * / re-categorise must not resurrect). Leaves the raw item in the book.
 */
export function retirePlannedAgainstHistoric(
  items: CashflowItem[],
  coveredMonths: readonly string[],
  /** Newest statement row (YYYY-MM-DD); its month is only covered up to that day. */
  cut?: string | null,
): { items: CashflowItem[]; changed: boolean } {
  const covered = new Set(
    coveredMonths.filter((ym) => /^\d{4}-\d{2}$/.test(ym)),
  );
  if (covered.size === 0) return { items, changed: false };

  let changed = false;
  const next = items.map((item) => {
    const add = monthsHitByItem(item, covered, cut);
    if (add.length === 0) return item;
    const supersededMonths = unionMonths(item.supersededMonths, add);
    if (
      supersededMonths.length === (item.supersededMonths?.length ?? 0) &&
      supersededMonths.every((m, i) => m === item.supersededMonths![i])
    ) {
      return item;
    }
    changed = true;
    return { ...item, supersededMonths };
  });

  return { items: next, changed };
}
