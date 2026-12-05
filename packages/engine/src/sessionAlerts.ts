/**
 * Session alerts composed on the client — earnings, clearance window, checks passed.
 * Pure: no I/O. Distinct from tape-evaluated SymbolAlertRule firings.
 */

import { sessionAlertChip, sessionAlertNotice } from "./householdCopy.js";

export type SessionAlertKind =
  | "earnings"
  | "ready-to-look"
  | "clearance-expiring";

export type EarningsEventInput = {
  symbol: string;
  date: string;
};

export type ClearanceExpiringInput = {
  symbol: string;
  hoursRemaining: number;
  intent?: string;
};

export type SessionAlert = {
  id: string;
  symbol: string;
  kind: SessionAlertKind;
  message: string;
  /** ISO day of the event (earnings); empty otherwise. */
  date: string;
  daysUntil: number;
};

function parseDay(iso: string): number | null {
  const t = Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(t) ? t : null;
}

export function daysUntilIso(dateIso: string, asOfIso: string): number {
  const a = parseDay(asOfIso);
  const b = parseDay(dateIso);
  if (a == null || b == null) return 99;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Earnings today or tomorrow (default maxDays = 1) → session alerts for Review.
 */
export function buildEarningsSessionAlerts(
  events: EarningsEventInput[],
  opts?: { asOf?: string; maxDays?: number },
): SessionAlert[] {
  const asOf = (opts?.asOf ?? new Date().toISOString()).slice(0, 10);
  const maxDays = opts?.maxDays ?? 1;
  const out: SessionAlert[] = [];
  const seen = new Set<string>();

  for (const e of events) {
    const sym = e.symbol.trim().toUpperCase();
    if (!sym || seen.has(sym)) continue;
    const days = daysUntilIso(e.date, asOf);
    if (days < 0 || days > maxDays) continue;
    seen.add(sym);
    const when =
      days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
    out.push({
      id: `earnings:${sym}:${e.date.slice(0, 10)}`,
      symbol: sym,
      kind: "earnings",
      message: sessionAlertNotice("earnings", sym, {
        when,
        date: e.date.slice(0, 10),
      }).what,
      date: e.date.slice(0, 10),
      daysUntil: days,
    });
  }

  out.sort((a, b) => a.daysUntil - b.daysUntil || a.symbol.localeCompare(b.symbol));
  return out;
}

/** Granted clearances with ≤ maxHours left (default 12). */
export function buildClearanceExpiringSessionAlerts(
  rows: ClearanceExpiringInput[],
  opts?: { maxHours?: number },
): SessionAlert[] {
  const maxHours = opts?.maxHours ?? 12;
  const out: SessionAlert[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const sym = r.symbol.trim().toUpperCase();
    const hours = r.hoursRemaining;
    if (!sym || seen.has(sym)) continue;
    if (!(hours > 0) || hours > maxHours) continue;
    seen.add(sym);
    const hrs = Math.max(1, Math.round(hours));
    out.push({
      id: `clearance:${sym}`,
      symbol: sym,
      kind: "clearance-expiring",
      message: sessionAlertNotice("clearance-expiring", sym, {
        hoursRemaining: hrs,
        intent: r.intent,
      }).what,
      date: "",
      daysUntil: 0,
    });
  }
  out.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return out;
}

/** Watch conditions all met → checks-passed session alerts. */
export function buildReadyToLookSessionAlerts(
  symbols: string[],
): SessionAlert[] {
  const seen = new Set<string>();
  const out: SessionAlert[] = [];
  for (const raw of symbols) {
    const sym = raw.trim().toUpperCase();
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    out.push({
      id: `ready:${sym}`,
      symbol: sym,
      kind: "ready-to-look",
      message: sessionAlertNotice("ready-to-look", sym).what,
      date: "",
      daysUntil: 0,
    });
  }
  out.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return out;
}

/** Time-critical first: earnings → clearance expiring → ready-to-look. */
export function mergeSessionAlerts(
  ...groups: SessionAlert[][]
): SessionAlert[] {
  const order: Record<SessionAlertKind, number> = {
    earnings: 0,
    "clearance-expiring": 1,
    "ready-to-look": 2,
  };
  return groups
    .flat()
    .sort(
      (a, b) =>
        order[a.kind] - order[b.kind] ||
        a.daysUntil - b.daysUntil ||
        a.symbol.localeCompare(b.symbol),
    );
}

export function sessionAlertKindLabel(kind: SessionAlertKind): string {
  return sessionAlertChip(kind);
}
