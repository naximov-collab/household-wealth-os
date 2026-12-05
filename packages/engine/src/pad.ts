import type { HoldingLot, IsoDate } from "./types.js";

/** Default UK PAD-style minimum hold (calendar days). */
export const DEFAULT_MIN_HOLD_DAYS = 30;

function parseIso(iso: IsoDate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIso(d: Date): IsoDate {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Add calendar days (UTC date arithmetic). */
export function addCalendarDays(iso: IsoDate, days: number): IsoDate {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatIso(d);
}

/** Whole calendar days from `from` to `to` (to - from). */
export function calendarDaysBetween(from: IsoDate, to: IsoDate): number {
  const a = parseIso(from).getTime();
  const b = parseIso(to).getTime();
  return Math.round((b - a) / 86400000);
}

/** Local calendar today (PAD uses the user's date, not UTC shift). */
export function todayIso(now: Date = new Date()): IsoDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface LotPadStatus {
  lot: HoldingLot;
  /** First calendar day the lot may be sold under min-hold rule */
  freeOn: IsoDate;
  /** Days held as of asOf (0 = acquired today) */
  daysHeld: number;
  /** Days remaining until free (0 = unrestricted) */
  daysRemaining: number;
  restricted: boolean;
}

export function lotPadStatus(
  lot: HoldingLot,
  asOf: IsoDate,
  minHoldDays: number = DEFAULT_MIN_HOLD_DAYS,
): LotPadStatus {
  const freeOn = addCalendarDays(lot.acquiredOn, minHoldDays);
  const daysHeld = calendarDaysBetween(lot.acquiredOn, asOf);
  const daysRemaining = Math.max(0, calendarDaysBetween(asOf, freeOn));
  // Restricted while asOf is strictly before freeOn
  const restricted = asOf < freeOn;
  return { lot, freeOn, daysHeld, daysRemaining, restricted };
}

export function summarizeLotsPad(
  lots: HoldingLot[],
  asOf: IsoDate,
  minHoldDays: number = DEFAULT_MIN_HOLD_DAYS,
): {
  statuses: LotPadStatus[];
  restrictedQty: number;
  sellableQty: number;
  restrictedLotCount: number;
  nextFreeOn: IsoDate | null;
} {
  const statuses = lots
    .filter((l) => l.qty > 1e-9)
    .map((l) => lotPadStatus(l, asOf, minHoldDays))
    .sort((a, b) => a.freeOn.localeCompare(b.freeOn));

  let restrictedQty = 0;
  let sellableQty = 0;
  let restrictedLotCount = 0;
  let nextFreeOn: IsoDate | null = null;

  for (const s of statuses) {
    if (s.restricted) {
      restrictedQty += s.lot.qty;
      restrictedLotCount += 1;
      if (!nextFreeOn || s.freeOn < nextFreeOn) nextFreeOn = s.freeOn;
    } else {
      sellableQty += s.lot.qty;
    }
  }

  return {
    statuses,
    restrictedQty,
    sellableQty,
    restrictedLotCount,
    nextFreeOn,
  };
}
