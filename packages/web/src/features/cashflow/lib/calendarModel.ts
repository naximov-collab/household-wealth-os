import type {
  HistoricDayRow,
  PlannedDayEvent,
  TimelineMonth,
} from "@investment-tracker/core";
import { currentDate, daysInUtcMonth } from "@investment-tracker/core";

export type CalendarZoom = "year" | "month" | "day";

const ZOOM_ORDER: CalendarZoom[] = ["year", "month", "day"];

export const WEEKDAY_TINY = ["M", "T", "W", "T", "F", "S", "S"] as const;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type CalendarDayCell = {
  date: string | null;
  day: number | null;
  historic: HistoricDayRow | null;
  events: PlannedDayEvent[];
  empty: boolean;
};

export function weekdayLabels(): readonly string[] {
  return WEEKDAYS;
}

export function zoomIndex(z: CalendarZoom): number {
  return ZOOM_ORDER.indexOf(z);
}

export function stepZoom(z: CalendarZoom, dir: 1 | -1): CalendarZoom {
  const i = zoomIndex(z);
  return ZOOM_ORDER[Math.max(0, Math.min(ZOOM_ORDER.length - 1, i + dir))];
}

/** Monday-first leading blanks for YYYY-MM. */
function leadingBlanksMonday(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return 0;
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return (dow + 6) % 7;
}

export function buildMonthDayCells(args: {
  month: string;
  historicDays: HistoricDayRow[];
  events: PlannedDayEvent[];
}): CalendarDayCell[] {
  const { month } = args;
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const days = daysInUtcMonth(month);
  const hist = new Map(args.historicDays.map((d) => [d.date, d]));
  const byDay = new Map<number, PlannedDayEvent[]>();
  for (const ev of args.events) {
    const list = byDay.get(ev.day) ?? [];
    list.push(ev);
    byDay.set(ev.day, list);
  }

  const cells: CalendarDayCell[] = [];
  const lead = leadingBlanksMonday(month);
  for (let i = 0; i < lead; i++) {
    cells.push({
      date: null,
      day: null,
      historic: null,
      events: [],
      empty: true,
    });
  }
  for (let d = 1; d <= days; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const historic = hist.get(date) ?? null;
    const events = byDay.get(d) ?? [];
    cells.push({
      date,
      day: d,
      historic,
      events,
      empty: !historic && events.length === 0,
    });
  }
  return cells;
}

/** Day numbers only — year mini-months must not load the ledger. */
export function miniMonthPads(ym: string): Array<number | null> {
  if (!/^\d{4}-\d{2}$/.test(ym)) return [];
  const lead = leadingBlanksMonday(ym);
  const days = daysInUtcMonth(ym);
  const out: Array<number | null> = [];
  for (let i = 0; i < lead; i++) out.push(null);
  for (let d = 1; d <= days; d++) out.push(d);
  return out;
}

export function headlineNet(m: TimelineMonth): number | null {
  if (m.historic) return m.historic.cashDelta ?? m.historic.net;
  if (m.forecast) return m.forecast.net;
  return null;
}

/**
 * Money that fits a phone-width day cell on one line: a real minus sign (no
 * line break after it), no pennies, and "£14.8k" from five figures up.
 */
export function cellMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}£${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 100_000) return `${sign}£${Math.round(abs / 1000)}k`;
  if (abs >= 10_000) return `${sign}£${(abs / 1000).toFixed(1)}k`;
  return `${sign}£${Math.round(abs).toLocaleString("en-GB")}`;
}

/** Even shorter for the running-balance badge: "£7.9k", "£915", "−£1.2k". */
export function badgeMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}£${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 10_000) return `${sign}£${Math.round(abs / 1000)}k`;
  if (abs >= 1000) return `${sign}£${(abs / 1000).toFixed(1)}k`;
  return `${sign}£${Math.round(abs)}`;
}

export type DayBalanceTone = "ok" | "low" | "negative";

export type DayBalance = { balance: number; tone: DayBalanceTone };

/**
 * Cash after each day of the month, walked from the previous month's closing
 * figure through the day cells to this month's closing figure. Placed lines
 * (statement days, planned items) move cash on their day; whatever remains of
 * the month's movement (run-rate lines with no day) is spread evenly so the
 * last day lands exactly on the month-end total.
 *
 * `lowBelow` marks the "near zero" band — below it the badge turns amber,
 * below zero red.
 */
export function runningDayBalances(args: {
  month: TimelineMonth;
  prevTotal: number | null | undefined;
  cells: CalendarDayCell[];
  lowBelow: number;
}): Map<string, DayBalance> {
  const out = new Map<string, DayBalance>();
  const end = args.month.overallTotal;
  if (end == null) return out;
  const days = args.cells.filter(
    (c): c is CalendarDayCell & { date: string } => c.date != null,
  );
  if (days.length === 0) return out;
  const nets = days.map((c) => {
    const hist = c.historic?.net ?? 0;
    // Undated regulars are drawn on the 1st for the grid. Cash still spreads.
    const planned = c.events
      .filter((e) => !e.spread)
      .reduce((s, e) => s + e.amount, 0);
    return hist + planned;
  });
  const placed = nets.reduce((s, n) => s + n, 0);
  const start = args.prevTotal ?? end - placed;
  const perDay = (end - start - placed) / days.length;
  let bal = start;
  days.forEach((c, i) => {
    bal += nets[i]! + perDay;
    const balance = Math.round(bal);
    out.set(c.date, {
      balance,
      tone: balance < 0 ? "negative" : balance < args.lowBelow ? "low" : "ok",
    });
  });
  return out;
}

/**
 * "Near zero" for the running balance: a fifth of what the month spends,
 * never below £250. A £4,000 month turns amber under £800.
 */
export function lowCashLevel(m: TimelineMonth): number {
  const spend = m.historic?.spend ?? m.forecast?.spend ?? 0;
  return Math.max(250, Math.round(spend * 0.2));
}

export function monthShortName(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return MONTH_SHORT[m - 1] ?? ym;
}

/** Quiet "Aug 2026" for the desktop month stepper. */
export function quietMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  return `${monthShortName(ym)} ${ym.slice(0, 4)}`;
}

function adjacentMonth(ym: string, dir: 1 | -1): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Same calendar day in `ym`, or the last day if that month is shorter. */
export function dateInMonth(ym: string, day: number): string {
  const last = daysInUtcMonth(ym);
  const d = Math.min(Math.max(1, day), last || 1);
  return `${ym}-${String(d).padStart(2, "0")}`;
}

export function stepTimelineMonth(
  months: string[],
  current: string,
  dir: 1 | -1,
): string | null {
  const next = adjacentMonth(current, dir);
  if (months.includes(next)) return next;
  const sorted = [...months].sort();
  if (dir > 0) return sorted.find((m) => m > current) ?? null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i] < current) return sorted[i];
  }
  return null;
}

export function stepTimelineYear(
  years: string[],
  current: string,
  dir: 1 | -1,
): string | null {
  const sorted = [...new Set(years)].sort();
  const i = sorted.indexOf(current);
  if (i >= 0) return sorted[i + dir] ?? null;
  if (dir > 0) return sorted.find((y) => y > current) ?? null;
  for (let k = sorted.length - 1; k >= 0; k--) {
    if (sorted[k] < current) return sorted[k];
  }
  return null;
}

export function monthInYear(
  months: string[],
  year: string,
  preferMm: string,
): string | null {
  return (
    months.find((m) => m === `${year}-${preferMm}`) ??
    months.find((m) => m.startsWith(year)) ??
    null
  );
}

export function yearsInTimeline(months: TimelineMonth[]): string[] {
  const years: string[] = [];
  for (const m of months) {
    const y = m.month.slice(0, 4);
    if (years[years.length - 1] !== y) years.push(y);
  }
  return years;
}

/** Twelve Jan–Dec slots for one year; null = outside the timeline. */
export function yearMonthSlots(
  months: TimelineMonth[],
  year: string,
): Array<TimelineMonth | null> {
  const map = new Map(
    months.filter((m) => m.month.startsWith(year)).map((m) => [m.month, m]),
  );
  const slots: Array<TimelineMonth | null> = [];
  for (let i = 1; i <= 12; i++) {
    slots.push(map.get(`${year}-${String(i).padStart(2, "0")}`) ?? null);
  }
  return slots;
}

export function firstBusyDate(cells: CalendarDayCell[]): string | null {
  const hit = cells.find((c) => c.date && !c.empty);
  return hit?.date ?? cells.find((c) => c.date)?.date ?? null;
}

export type LiveChartPoint = {
  key: string;
  label: string;
  historic: number | null;
  forecast: number | null;
  /** Month in − out (historic or forecast net for this grain). */
  monthNet: number | null;
  /** Liquid cash + savings as of this point (month end, or as-of-now). */
  overallTotal: number | null;
  inflow: number | null;
  outflow: number | null;
  today: boolean;
  hits: number;
};

function isoToday(): string {
  return currentDate();
}

/** Visible series for the living chart — grain follows calendar zoom. */
export function buildLiveChartPoints(args: {
  months: TimelineMonth[];
  zoom: CalendarZoom;
  focusedMonth: string | null;
  selectedDate: string | null;
  dayCells: CalendarDayCell[];
}): LiveChartPoint[] {
  const today = isoToday();
  const todayMonth = today.slice(0, 7);
  const { months, zoom, focusedMonth, selectedDate, dayCells } = args;
  const dated = dayCells.filter((c) => c.date && c.day != null);

  if (zoom === "year") {
    if (months.length === 0) return [];
    const hasStock = months.some((m) => m.overallTotal != null);
    return months.map((m) => {
      const flow = m.historic ?? m.forecast;
      const monthNet =
        m.historic?.cashDelta ??
        m.historic?.net ??
        (m.forecast ? m.forecast.net : null);
      const jan = m.month.endsWith("-01");
      const stock = m.overallTotal;
      const here = m.month === todayMonth;
      const past = m.month < todayMonth;
      return {
        key: m.month,
        label: jan ? m.month.slice(0, 4) : monthShortName(m.month),
        historic: hasStock
          ? stock != null && (past || here)
            ? stock
            : null
          : m.historic
            ? m.historic.net
            : null,
        forecast: hasStock
          ? stock != null && (!past || here)
            ? stock
            : null
          : m.forecast && m.source === "forecast"
            ? m.forecast.net
            : null,
        monthNet,
        overallTotal: stock,
        inflow: m.historic?.cashIn ?? flow?.income ?? null,
        outflow: m.historic?.cashOut ?? flow?.spend ?? null,
        today: here,
        hits: m.historic?.txnCount ?? 0,
      };
    });
  }

  if (dated.length > 0) {
    const ym =
      focusedMonth ?? dated[0].date!.slice(0, 7);
    const rowIdx = months.findIndex((m) => m.month === ym);
    const row = rowIdx >= 0 ? months[rowIdx] : undefined;
    const prev = rowIdx > 0 ? months[rowIdx - 1] : undefined;
    const historicMonth =
      row?.source === "historic" || row?.source === "both";
    const anyEvents = dated.some((c) => c.events.length > 0);
    const flatForecast =
      !historicMonth && !anyEvents && row?.forecast ? row.forecast.net : null;
    // With a savings figure the line is the cash balance after each day:
    // solid up to today, projected from today on. Without one it falls back
    // to the day's net.
    const balances =
      row && row.overallTotal != null
        ? runningDayBalances({
            month: row,
            prevTotal: prev?.overallTotal ?? null,
            cells: dated,
            lowBelow: lowCashLevel(row),
          })
        : null;

    const days: LiveChartPoint[] = dated.map((c) => {
      const date = c.date!;
      const placed = c.events.filter((e) => !e.spread);
      const evSum = placed.reduce((s, e) => s + e.amount, 0);
      const hasEv = placed.length > 0;
      // Quiet forecast days: 0 when the month has planned events so the
      // month/day line spans the full window; flat month net only when
      // nothing is scheduled on any day.
      const quietNet = historicMonth
        ? 0
        : anyEvents
          ? 0
          : flatForecast;
      const dayNet = c.historic
        ? c.historic.net
        : hasEv
          ? evSum
          : quietNet;
      const bal = balances?.get(date)?.balance ?? null;
      const past = date < today;
      const here = date === today;
      // Beside a cash balance, "day" means what was placed on that day —
      // statement lines or planned items — not the month's spread run-rate.
      const placedNet = c.historic ? c.historic.net : evSum;
      return {
        key: date,
        label: String(c.day),
        historic:
          bal != null
            ? past || here
              ? bal
              : null
            : c.historic
              ? c.historic.net
              : historicMonth
                ? 0
                : null,
        forecast:
          bal != null
            ? !past || here
              ? bal
              : null
            : historicMonth
              ? null
              : dayNet,
        monthNet: bal != null ? placedNet : dayNet,
        overallTotal: bal ?? row?.overallTotal ?? null,
        inflow: c.historic?.income ?? (hasEv && evSum > 0 ? evSum : null),
        outflow: c.historic?.spend ?? (hasEv && evSum < 0 ? -evSum : null),
        today: here,
        hits: (c.historic?.txnCount ?? 0) + c.events.length,
      };
    });

    if (zoom === "day" && selectedDate) {
      const idx = days.findIndex((p) => p.key === selectedDate);
      if (idx >= 0) {
        const lo = Math.max(0, idx - 10);
        const hi = Math.min(days.length, idx + 11);
        return days.slice(lo, hi);
      }
    }
    return days;
  }

  return [];
}

export function liveChartCaption(
  zoom: CalendarZoom,
  focusedMonth: string | null,
  selectedDate: string | null,
  spanKeys?: string[],
  stock?: boolean,
): string {
  if (zoom === "day" && selectedDate) {
    const day = Number(selectedDate.slice(8, 10));
    const name = focusedMonth ? monthShortName(focusedMonth) : "";
    return `${day} ${name} · ${stock ? "cash around this day" : "around this day"}`;
  }
  if (zoom === "month" && focusedMonth) {
    return `${monthShortName(focusedMonth)} ${focusedMonth.slice(0, 4)} · ${stock ? "cash after each day" : "each day"}`;
  }
  const first = spanKeys?.[0]?.slice(0, 4);
  const last = spanKeys?.[spanKeys.length - 1]?.slice(0, 4);
  const grain = stock ? "cash as of each month" : "monthly leftover";
  if (first && last && first !== last) {
    return `${first}–${last} · ${grain}`;
  }
  const year = first ?? (focusedMonth ?? "").slice(0, 4);
  return year ? `${year} · ${grain}` : "Historic months versus the forecast";
}
