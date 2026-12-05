/**
 * UK inflation helpers — real-terms money using a CPI index series.
 * Series points are monthly (or annual) index levels, not % rates.
 */

import { round2 } from "./money";
import type { PropertyRecord } from "./property";

export type CpiIndexPoint = {
  /** YYYY-MM or YYYY-MM-DD */
  date: string;
  /** Index level (any base; only ratios matter) */
  index: number;
};

/** Normalise to YYYY-MM for lookup. */
export function toYearMonth(iso: string): string {
  const s = iso.trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 7);
  if (/^\d{4}$/.test(s)) return `${s}-06`;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return s;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Nearest available CPI index on or before `date` (YYYY-MM / ISO).
 * Falls back to earliest point if all later.
 */
export function cpiIndexOnOrBefore(
  series: CpiIndexPoint[],
  date: string,
): CpiIndexPoint | null {
  if (!series.length) return null;
  const ym = toYearMonth(date);
  const sorted = series
    .filter((p) => p.index > 0 && Number.isFinite(p.index))
    .slice()
    .sort((a, b) => toYearMonth(a.date).localeCompare(toYearMonth(b.date)));
  if (!sorted.length) return null;
  let best: CpiIndexPoint | null = null;
  for (const p of sorted) {
    if (toYearMonth(p.date) <= ym) best = p;
    else break;
  }
  return best ?? sorted[0];
}

/** Latest point in series. */
export function cpiLatest(series: CpiIndexPoint[]): CpiIndexPoint | null {
  if (!series.length) return null;
  return series
    .filter((p) => p.index > 0)
    .slice()
    .sort((a, b) => toYearMonth(a.date).localeCompare(toYearMonth(b.date)))
    .at(-1) ?? null;
}

/**
 * Convert £ amount from `fromDate` purchasing power to `toDate` using CPI.
 * amount_today = amount * (cpi_to / cpi_from)
 */
export function inflateMoney(
  amount: number,
  fromDate: string,
  toDate: string,
  series: CpiIndexPoint[],
): number | null {
  if (!Number.isFinite(amount)) return null;
  const a = cpiIndexOnOrBefore(series, fromDate);
  const b = cpiIndexOnOrBefore(series, toDate);
  if (!a || !b || a.index <= 0 || b.index <= 0) return null;
  return round2(amount * (b.index / a.index));
}

export type PropertyRealTerms = {
  purchaseDate: string;
  purchasePrice: number;
  estimatedValue: number;
  /** Purchase price expressed in as-of £ */
  purchaseInAsOfGbp: number;
  /** Nominal: value − purchase */
  nominalChange: number;
  /** Real: value − inflation-adjusted purchase */
  realChange: number;
  nominalPct: number | null;
  realPct: number | null;
  cpiFrom: CpiIndexPoint;
  cpiTo: CpiIndexPoint;
};

/**
 * Real-terms price change for a property (full property value, not ownership-scaled).
 */
export function propertyRealTerms(
  p: Pick<
    PropertyRecord,
    "purchasePrice" | "purchaseDate" | "estimatedValue" | "valueAsOf"
  >,
  series: CpiIndexPoint[],
  asOf?: string,
): PropertyRealTerms | null {
  if (!p.purchaseDate || !(p.purchasePrice > 0) || !(p.estimatedValue > 0)) {
    return null;
  }
  const to = asOf ?? p.valueAsOf ?? new Date().toISOString().slice(0, 10);
  const fromPt = cpiIndexOnOrBefore(series, p.purchaseDate);
  const toPt = cpiIndexOnOrBefore(series, to);
  if (!fromPt || !toPt) return null;
  const purchaseInAsOfGbp = round2(
    p.purchasePrice * (toPt.index / fromPt.index),
  );
  const nominalChange = round2(p.estimatedValue - p.purchasePrice);
  const realChange = round2(p.estimatedValue - purchaseInAsOfGbp);
  return {
    purchaseDate: p.purchaseDate,
    purchasePrice: p.purchasePrice,
    estimatedValue: p.estimatedValue,
    purchaseInAsOfGbp,
    nominalChange,
    realChange,
    nominalPct:
      p.purchasePrice > 0
        ? nominalChange / p.purchasePrice
        : null,
    realPct:
      purchaseInAsOfGbp > 0 ? realChange / purchaseInAsOfGbp : null,
    cpiFrom: fromPt,
    cpiTo: toPt,
  };
}
