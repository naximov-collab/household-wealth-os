/** A true minus sign (U+2212) for negatives: same width as "+", read as "minus". */
export function withMinus(s: string): string {
  return s.replace(/^-/, "−");
}

export function gbp(n: number, digits = 0): string {
  return withMinus(
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(n),
  );
}

export function gbpPrecise(n: number): string {
  return gbp(n, 2);
}

/** Signed change, e.g. "+5.0%" / "−2.1%" — for deltas and returns. */
export function pct(n: number, digits = 1): string {
  const sign = n > 0 ? "+" : "";
  return withMinus(`${sign}${n.toFixed(digits)}%`);
}

/** Unsigned share of a whole, e.g. "62%" — for LTV, usage, progress. */
export function ratioPct(n: number, digits = 0): string {
  return `${n.toFixed(digits)}%`;
}

export function qty(n: number, maxDigits = 4): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n - Math.round(n)) < 1e-9) return Math.round(n).toLocaleString("en-GB");
  return n.toLocaleString("en-GB", {
    maximumFractionDigits: maxDigits,
    minimumFractionDigits: 0,
  });
}

/** First / last ISO dates from engine eventsLog lines ("YYYY-MM-DD …"). */
export function tradeDateRangeFromEventsLog(
  eventsLog: string[] | undefined,
): { first: string | null; last: string | null } {
  const dates: string[] = [];
  for (const line of eventsLog ?? []) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(line);
    if (m) dates.push(m[1]);
  }
  if (dates.length === 0) return { first: null, last: null };
  dates.sort();
  return { first: dates[0], last: dates[dates.length - 1] };
}

/**
 * British long date with full month, e.g. "3 August 2026".
 * Accepts ISO date (YYYY-MM-DD), ISO datetime, or Date.
 */
export function formatDate(value: string | Date | null | undefined): string {
  const d = parseDateInput(value);
  if (!d) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * A calendar day with no measured clock: `YYYY-MM-DD`, or that day stored
 * as UTC midnight (`T00:00:00.000Z`). A real quote time is neither of those.
 */
function isDayOnly(value: string | Date | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const s = value.trim();
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) ||
    /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?Z$/.test(s)
  );
}

function clockPart(d: Date): string {
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * British long date + 24h time, e.g. "3 August 2026, 14:30".
 * A day with no clock stays a day — midnight is not invented.
 */
export function formatDateTime(value: string | Date | null | undefined): string {
  const d = parseDateInput(value);
  if (!d) return "—";
  const datePart = formatDate(value);
  if (isDayOnly(value)) return datePart;
  return `${datePart}, ${clockPart(d)}`;
}

/**
 * When a shared copy was last saved. The empty-file stamp (1 Jan 1970)
 * is not a save.
 */
export function formatRecordedAt(value: string | null | undefined): string {
  if (value == null || value === "") return "—";
  const t = Date.parse(value);
  if (!Number.isFinite(t) || t <= 0) return "Not saved yet";
  return formatDateTime(value);
}

/** "6 Sep 2021" — for dense readouts such as a weekly chart. */
export function formatDateShort(
  value: string | Date | null | undefined,
): string {
  const d = parseDateInput(value);
  if (!d) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "2 Sep 2026, 05:29" — fits a chip beside a button on a phone. */
export function formatDateTimeShort(
  value: string | Date | null | undefined,
): string {
  const d = parseDateInput(value);
  if (!d) return "—";
  const datePart = formatDateShort(value);
  if (isDayOnly(value)) return datePart;
  return `${datePart}, ${clockPart(d)}`;
}

function parseDateInput(value: string | Date | null | undefined): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const s = String(value).trim();
  // Calendar-only ISO: parse as local date (avoid UTC day shift)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    const local = new Date(y, m - 1, d);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
