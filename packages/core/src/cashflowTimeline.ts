/**
 * Merge historic actual months with forecast run-rate + planned events.
 * Does not rewrite categorise / import — derived calendar rollup only.
 */

import {
  addMonths,
  currentMonth,
  isRegularItem,
  isScheduledItem,
  itemActiveInMonth,
  monthlyDiscretionaryForMonth,
  monthlyEssentialsForMonth,
  monthlyIncomeForMonth,
  plannedDayInMonth,
  scheduledHitInMonth,
  type CashflowItem,
} from "./cashflow";
import type { HistoricMonthRow } from "./historicCashflow";
import { round2 } from "./money";
import {
  historicStatementMonths,
  partialCoverageDay,
  planSupersededInMonth,
  statementCoverageCut,
} from "./plannedOverride";
import { isBankRecurringItem } from "./recurringCashflow";

export type TimelineSource = "historic" | "forecast" | "both";

export type TimelineForecast = {
  income: number;
  spend: number;
  net: number;
  scheduledIncome: number;
  scheduledExpense: number;
  events: string[];
};

export type TimelineMonth = {
  month: string;
  source: TimelineSource;
  historic: {
    income: number;
    spend: number;
    net: number;
    txnCount: number;
    /** income + transfer-in — cash that arrived this month */
    cashIn: number;
    /** spend + transfer-out — cash that left this month */
    cashOut: number;
    /** Statement cash movement (net + transfers). Used to walk overall cash. */
    cashDelta: number;
  } | null;
  forecast: TimelineForecast | null;
  /** Historic net − forecast/typical when a comparison exists. */
  impact: number | null;
  /**
   * Liquid cash + savings as of this month (end of month, or as-of-now for today).
   * Reconstructed by walking historic month nets back from a known baseline,
   * and forecast nets forward. Null when no savings figure exists.
   */
  overallTotal: number | null;
};

/** In / Out / Net on the calendar month strip — every statement line. */
export function calendarMonthTotals(m: TimelineMonth): {
  income: number;
  spend: number;
  net: number;
} {
  if (m.historic) {
    return {
      income: m.historic.cashIn,
      spend: m.historic.cashOut,
      net: m.historic.cashDelta,
    };
  }
  const pred = m.forecast;
  return {
    income: pred?.income ?? 0,
    spend: pred?.spend ?? 0,
    net: pred?.net ?? 0,
  };
}

export type PlannedDayEvent = {
  id: string;
  label: string;
  /** Signed: +in / −out */
  amount: number;
  kind: "income" | "spend";
  day: number;
  /** False when the plan has no due day and `day` is only a grid placement. */
  dayKnown?: boolean;
  /**
   * Undated regular pay or bill, shown on the 1st so the day grid matches
   * the month. The cash walk still spreads it — a typed balance dated today
   * is not treated as if the whole month already landed.
   */
  spread?: boolean;
};

export function daysInUtcMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return 0;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthRange(from: string, to: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to)) return [];
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addMonths(cur, 1);
    if (out.length > 240) break;
  }
  return out;
}

/**
 * Run-rate + scheduled spikes for one YYYY-MM (no cash balance). In a
 * statement month only the spikes still due after the last statement row
 * count (`cut`); a month covered end to end keeps its run-rate lines only.
 */
export function expectedMonthFlow(
  items: CashflowItem[],
  month: string,
  coveredMonths?: ReadonlySet<string>,
  cut?: string | null,
): TimelineForecast {
  const baseIn = monthlyIncomeForMonth(items, month);
  const baseOut =
    monthlyEssentialsForMonth(items, month) +
    monthlyDiscretionaryForMonth(items, month);
  let scheduledIncome = 0;
  let scheduledExpense = 0;
  const events: string[] = [];

  for (const item of items) {
    if (planSupersededInMonth(item, month, coveredMonths, cut)) continue;
    const hit = scheduledHitInMonth(item, month);
    if (hit.income > 0) {
      scheduledIncome += hit.income;
      if (hit.label) events.push(`+ ${hit.label}`);
    }
    if (hit.expense > 0) {
      scheduledExpense += hit.expense;
      if (hit.label) events.push(`− ${hit.label}`);
    }
  }

  const income = round2(baseIn + scheduledIncome);
  const spend = round2(baseOut + scheduledExpense);
  return {
    income,
    spend,
    net: round2(income - spend),
    scheduledIncome: round2(scheduledIncome),
    scheduledExpense: round2(scheduledExpense),
    events,
  };
}

/**
 * One month's planned money for a headline card: the regular run-rate plus
 * dated plans that land in the month.
 *
 * A dated income plan already matched to a bank receipt still counts — the
 * money arrived. A matched bill does not: its bank payment is already in the
 * run-rate as a bank-auto line, so counting the plan too would double it.
 */
export function plannedMonthTotals(
  items: CashflowItem[],
  month: string,
): { income: number; essentials: number; discretionary: number; net: number } {
  let income = monthlyIncomeForMonth(items, month);
  let essentials = monthlyEssentialsForMonth(items, month);
  let discretionary = monthlyDiscretionaryForMonth(items, month);
  for (const item of items) {
    if (item.kind === "income") {
      income += scheduledHitInMonth({ ...item, supersededMonths: undefined }, month).income;
      continue;
    }
    const out = scheduledHitInMonth(item, month).expense;
    if (item.kind === "bill") essentials += out;
    else discretionary += out;
  }
  return {
    income: round2(income),
    essentials: round2(essentials),
    discretionary: round2(discretionary),
    net: round2(income - essentials - discretionary),
  };
}

function regularMonthlyMagnitude(item: CashflowItem): number {
  if (!isRegularItem(item) || item.amount <= 0) return 0;
  if (item.cadence === "weekly") return round2((item.amount * 52) / 12);
  if (item.cadence === "annual") return round2(item.amount / 12);
  return item.amount;
}

/** Scheduled (one-off / annual) plans still live in the month, on their due day. */
function scheduledDayEvents(
  items: CashflowItem[],
  month: string,
  coveredMonths?: ReadonlySet<string>,
  cut?: string | null,
): PlannedDayEvent[] {
  const last = daysInUtcMonth(month);
  const cutDay = coveredMonths?.has(month)
    ? partialCoverageDay(month, cut)
    : null;
  const out: PlannedDayEvent[] = [];
  for (const item of items) {
    if (!isScheduledItem(item)) continue;
    if (planSupersededInMonth(item, month, coveredMonths, cut)) continue;
    const hit = scheduledHitInMonth(item, month);
    if (!hit.label) continue;
    const raw = plannedDayInMonth(item, month);
    // No due day: sits on the 1st, or on the first day the statement has not
    // reached yet once actuals cover the start of the month.
    const fallback = cutDay != null ? cutDay + 1 : 1;
    const day = Math.min(last, Math.max(1, raw ?? fallback));
    const amount =
      item.kind === "income" ? hit.income : -Math.abs(hit.expense);
    out.push({
      id: item.id,
      label: item.label,
      amount,
      kind: item.kind === "income" ? "income" : "spend",
      day,
      dayKnown: raw != null,
    });
  }
  return out;
}

/**
 * Undated regular pay and bills, parked on the 1st so a forecast month's
 * day grid adds up to In / Out / Net. Statement months already have the
 * days that moved. `spread` keeps them out of the cash walk.
 */
function undatedRegularDayEvents(
  items: CashflowItem[],
  month: string,
): PlannedDayEvent[] {
  const out: PlannedDayEvent[] = [];
  for (const item of items) {
    if (!isRegularItem(item) || isBankRecurringItem(item)) continue;
    if (!itemActiveInMonth(item, month)) continue;
    if (plannedDayInMonth(item, month) != null) continue;
    const mag = regularMonthlyMagnitude(item);
    if (mag <= 0) continue;
    out.push({
      id: item.id,
      label: item.label,
      amount: item.kind === "income" ? mag : -mag,
      kind: item.kind === "income" ? "income" : "spend",
      day: 1,
      dayKnown: false,
      spread: true,
    });
  }
  return out;
}

/**
 * Planned events that hit this month, placed on a due day (1st if unknown).
 * A month the statement covers end to end has none; the month where the
 * statement stops part-way keeps everything due after its last row.
 * A forecast month also parks undated regular pay and bills on the 1st.
 */
export function plannedEventsForMonth(
  items: CashflowItem[],
  month: string,
  coveredMonths?: ReadonlySet<string>,
  cut?: string | null,
): PlannedDayEvent[] {
  const covered = coveredMonths?.has(month) === true;
  const cutDay = covered ? partialCoverageDay(month, cut) : null;
  if (covered && cutDay == null) return [];
  const out = scheduledDayEvents(items, month, coveredMonths, cut);
  for (const item of items) {
    // High-confidence bank recurring → future calendar days (not historic days).
    const recurring = recurringDayEvent(item, month);
    if (!recurring) continue;
    if (cutDay != null && recurring.day <= cutDay) continue;
    out.push(recurring);
  }
  if (!covered) out.push(...undatedRegularDayEvents(items, month));
  return out;
}

/** A bank-recurring regular line placed on its usual day, or null. */
function recurringDayEvent(
  item: CashflowItem,
  month: string,
): PlannedDayEvent | null {
  if (!isBankRecurringItem(item) || !isRegularItem(item)) return null;
  if (!itemActiveInMonth(item, month)) return null;
  const mag = regularMonthlyMagnitude(item);
  if (mag <= 0) return null;
  const last = daysInUtcMonth(month);
  const raw = plannedDayInMonth(item, month);
  const day = Math.min(last, Math.max(1, raw ?? 1));
  return {
    id: item.id,
    label: item.label,
    amount: item.kind === "income" ? mag : -mag,
    kind: item.kind === "income" ? "income" : "spend",
    day,
    dayKnown: raw != null,
  };
}

/**
 * Split a month's forecast net into what falls on or before `cutDay` and what
 * is still to come after it. Planned items sit on their due day; run-rate
 * lines are spread evenly across the month.
 */
function splitForecastAtDay(
  items: CashflowItem[],
  month: string,
  cutDay: number,
  coveredMonths?: ReadonlySet<string>,
  /** Newest statement row (YYYY-MM-DD) — spikes due after it still count. */
  statementCut?: string | null,
): { before: number; after: number } {
  const flow = expectedMonthFlow(items, month, coveredMonths, statementCut);
  const days = daysInUtcMonth(month);
  if (days === 0) return { before: 0, after: flow.net };
  const cut = Math.max(0, Math.min(days, cutDay));
  // A statement month keeps its run-rate lines, and salary or rent still
  // lands on its usual day for the split; spikes already in the actuals are
  // superseded, later ones stay.
  const events = (
    coveredMonths?.has(month)
      ? [
          ...items
            .map((item) => recurringDayEvent(item, month))
            .filter((e): e is PlannedDayEvent => e != null),
          ...scheduledDayEvents(items, month, coveredMonths, statementCut),
        ]
      : plannedEventsForMonth(items, month, coveredMonths)
  ).filter((e) => !e.spread);
  const placed = events.reduce((s, e) => s + e.amount, 0);
  const spread = flow.net - placed;
  // A plan with no due day sits on the 1st only for the grid; for the balance
  // it is still to come until statement actuals retire it.
  const placedAfter = events
    .filter((e) => e.dayKnown === false || e.day > cut)
    .reduce((s, e) => s + e.amount, 0);
  const after = round2(placedAfter + (spread * (days - cut)) / days);
  return { before: round2(flow.net - after), after };
}

type OverallTotalsOptions = {
  /** YYYY-MM-DD the savings figure was observed. Defaults to the end of `today`. */
  asOf?: string | null;
  /** YYYY-MM-DD for today. Defaults to the end of the `today` month. */
  todayDate?: string | null;
  /** Plan items, so the anchor month can be split at the as-of day. */
  items?: CashflowItem[];
  coveredMonths?: ReadonlySet<string>;
  /** Newest statement row (YYYY-MM-DD); the current month's actuals stop there. */
  statementCut?: string | null;
};

function dayOf(iso: string, fallbackMonth: string): number {
  const d = Number(iso.slice(8, 10));
  return Number.isFinite(d) && d > 0 ? d : daysInUtcMonth(fallbackMonth);
}

/**
 * Cash at the end of each month, walked from a known savings figure.
 *
 * The figure is the balance on `asOf` (default: now). Its month ends at
 * baseline + whatever the plan still has after that day; each later month
 * adds its full movement (statement net for months with actuals, forecast net
 * otherwise); earlier months walk back through statement nets. Months with no
 * statement and no forecast move by 0 — history is never invented.
 */
export function attachOverallTotals(
  months: TimelineMonth[],
  baseline: number,
  today: string,
  opts: OverallTotalsOptions = {},
): TimelineMonth[] {
  if (months.length === 0) return months;

  const todayDate =
    opts.todayDate && opts.todayDate.startsWith(today)
      ? opts.todayDate
      : `${today}-${String(daysInUtcMonth(today)).padStart(2, "0")}`;
  let asOf = opts.asOf && /^\d{4}-\d{2}-\d{2}/.test(opts.asOf) ? opts.asOf.slice(0, 10) : todayDate;
  if (asOf > todayDate) asOf = todayDate;
  const anchorMonth = asOf.slice(0, 7);
  const anchorDay = dayOf(asOf, anchorMonth);
  const items = opts.items ?? [];
  const cut = opts.statementCut ?? null;

  const runRateTail = (m: TimelineMonth, afterDay: number): number => {
    if (items.length === 0) {
      const days = daysInUtcMonth(m.month);
      const net = m.forecast?.net ?? 0;
      return days > 0 ? (net * (days - Math.min(days, afterDay))) / days : 0;
    }
    return splitForecastAtDay(items, m.month, afterDay, opts.coveredMonths, cut).after;
  };

  /** Day the statement actuals reach in `month`; today when it is not the cut month. */
  const actualsThrough = (month: string): number => {
    const partial = partialCoverageDay(month, cut);
    if (month === today) {
      const todayDay = dayOf(todayDate, today);
      return partial != null ? Math.min(partial, todayDay) : todayDay;
    }
    return partial ?? daysInUtcMonth(month);
  };

  /** Statement cash movement — operating net plus transfers, so walk-back
   *  matches money that actually sat in the accounts. */
  const historicCashMove = (m: TimelineMonth): number => {
    if (!m.historic) return 0;
    return m.historic.cashDelta ?? m.historic.net;
  };

  /** Full-month movement for any month other than the anchor. */
  const wholeDelta = (m: TimelineMonth): number => {
    if (m.historic) {
      // Statement covers part of the month; the rest of the plan is still to come.
      const through = actualsThrough(m.month);
      const tail =
        through < daysInUtcMonth(m.month) ? runRateTail(m, through) : 0;
      return historicCashMove(m) + tail;
    }
    if (m.month < today) return 0;
    return m.forecast?.net ?? 0;
  };

  const totals: Array<number | null> = months.map(() => null);
  let origin = months.findIndex((m) => m.month === anchorMonth);
  let anchorElapsed = 0;
  let anchorTail = 0;
  if (origin < 0) {
    if (anchorMonth < months[0].month) {
      // Baseline predates the timeline: it is the opening balance of the first month.
      origin = 0;
      anchorTail = wholeDelta(months[0]);
    } else {
      // Cannot happen while today is inside the timeline; fail soft at the end.
      origin = months.length - 1;
      anchorElapsed = wholeDelta(months[origin]);
    }
  } else {
    const anchor = months[origin];
    if (anchor.historic && anchor.month < today) {
      // Past statement month: the balance is usually the month-end figure.
      const days = daysInUtcMonth(anchor.month);
      const frac = days > 0 ? (days - Math.min(days, anchorDay)) / days : 0;
      const move = historicCashMove(anchor);
      anchorTail = move * frac;
      anchorElapsed = move - anchorTail;
    } else {
      anchorTail = runRateTail(anchor, anchorDay);
      anchorElapsed = anchor.historic
        ? historicCashMove(anchor)
        : (anchor.forecast?.net ?? 0) - anchorTail;
    }
  }

  totals[origin] = round2(baseline + anchorTail);
  for (let i = origin + 1; i < months.length; i++) {
    totals[i] = round2((totals[i - 1] ?? baseline) + wholeDelta(months[i]));
  }
  for (let i = origin - 1; i >= 0; i--) {
    const next = months[i + 1];
    const move = i + 1 === origin ? anchorElapsed + anchorTail : wholeDelta(next);
    totals[i] = round2((totals[i + 1] ?? baseline) - move);
  }

  return months.map((m, i) => ({ ...m, overallTotal: totals[i] }));
}

export function buildCashflowTimeline(args: {
  historicMonths: HistoricMonthRow[];
  items: CashflowItem[];
  horizonMonths?: number;
  /** YYYY-MM. Defaults to the current month. */
  today?: string;
  /**
   * YYYY-MM-DD for today. Defaults to the real date when `today` is omitted,
   * otherwise to the end of the `today` month.
   */
  todayDate?: string;
  /** Latest known liquid savings. Omit or null if unknown — no invented history. */
  savingsBaseline?: number | null;
  /** YYYY-MM-DD the savings figure was observed. Defaults to today. */
  savingsAsOf?: string | null;
  /**
   * Newest statement row (YYYY-MM-DD). Defaults to the newest `lastDate` on
   * the historic rows. Plans due after it in that month stay live.
   */
  statementCut?: string | null;
}): TimelineMonth[] {
  const today = args.today ?? currentMonth();
  const todayDate =
    args.todayDate ?? (args.today == null ? isoTodayLocal() : undefined);
  const horizon = args.horizonMonths ?? 24;
  const hasPlan = args.items.length > 0;
  const histMap = new Map(args.historicMonths.map((m) => [m.month, m]));
  const histKeys = [...histMap.keys()].sort();
  const start = histKeys[0] ?? today;
  const forecastEnd = addMonths(today, Math.max(0, horizon));
  const lastHist = histKeys[histKeys.length - 1];
  const end =
    lastHist && lastHist > forecastEnd ? lastHist : forecastEnd;

  const coveredMonths = new Set(historicStatementMonths(args.historicMonths));
  // Statement rows dated after today are pending; coverage never runs ahead of now.
  const todayIso =
    todayDate ?? `${today}-${String(daysInUtcMonth(today)).padStart(2, "0")}`;
  const rawCut = args.statementCut ?? statementCoverageCut(args.historicMonths);
  const statementCut = rawCut && rawCut > todayIso ? todayIso : rawCut;

  // "Typical" is the average of complete statement months; the month still
  // running would drag it towards zero.
  const completeMonths = args.historicMonths.filter((m) => m.month < today);
  const typicalBasis = completeMonths.length ? completeMonths : args.historicMonths;
  const typicalNet = typicalBasis.length
    ? round2(
        typicalBasis.reduce((s, m) => s + m.net, 0) / typicalBasis.length,
      )
    : null;
  const todayDay =
    todayDate && todayDate.startsWith(today)
      ? Number(todayDate.slice(8, 10))
      : daysInUtcMonth(today);

  const rows = monthRange(start, end).map((month) => {
    const h = histMap.get(month);
    const historic = h
      ? {
          income: h.income,
          spend: h.spend,
          net: h.net,
          txnCount: h.txnCount,
          cashIn: round2(h.income + h.transferIn),
          cashOut: round2(h.spend + h.transferOut),
          cashDelta: round2(h.net + h.transferIn - h.transferOut),
        }
      : null;
    const forecast = hasPlan
      ? expectedMonthFlow(args.items, month, coveredMonths, statementCut)
      : null;
    let source: TimelineSource = "forecast";
    if (historic && forecast) source = "both";
    else if (historic) source = "historic";

    let impact: number | null = null;
    if (historic && forecast) {
      // Actuals so far are measured against the share of the forecast that
      // should have landed by the last statement row, not the whole month.
      const partial = partialCoverageDay(month, statementCut);
      const through =
        month === today
          ? Math.min(todayDay, partial ?? todayDay)
          : partial;
      const expected =
        through != null
          ? splitForecastAtDay(args.items, month, through, coveredMonths, statementCut).before
          : forecast.net;
      impact = round2(historic.net - expected);
    } else if (historic && typicalNet != null) {
      impact = round2(historic.net - typicalNet);
    } else if (forecast && typicalNet != null && month >= today) {
      impact = round2(forecast.net - typicalNet);
    }

    return {
      month,
      source,
      historic,
      forecast,
      impact,
      overallTotal: null,
    };
  });

  if (args.savingsBaseline != null) {
    return attachOverallTotals(rows, args.savingsBaseline, today, {
      asOf: args.savingsAsOf,
      todayDate,
      items: args.items,
      coveredMonths,
      statementCut,
    });
  }
  return rows;
}

/** Local calendar date, matching `currentMonth()` (no UTC month lag). */
function isoTodayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
