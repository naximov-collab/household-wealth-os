/**
 * Match journal entries to clearances and HL trade references after import.
 */

import { currentDate } from "@investment-tracker/core";
import {
  type ClearanceIntent,
  type ClearanceRecord,
  type RawTransaction,
} from "@investment-tracker/engine";
import { lookupTicker, TICKER_MAP } from "@investment-tracker/shared";
import {
  intentToJournalAction,
  type JournalAction,
  type JournalEntry,
} from "@/features/markets/lib/journalStore";

const MATCH_WINDOW_DAYS = 7;

type JournalMatchResult = {
  entries: JournalEntry[];
  clearances: ClearanceRecord[];
  journalLinked: number;
  hlLinked: number;
  clearancesMarkedTraded: number;
};

function journalDay(iso: string): string {
  return iso.slice(0, 10);
}

function daysApart(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00`);
  const db = Date.parse(`${b}T00:00:00`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 99;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

function actionMatchesIntent(action: JournalAction, intent: ClearanceIntent): boolean {
  return intentToJournalAction(intent) === action;
}

function isBuyAction(action: JournalAction): boolean {
  return action === "buy" || action === "add" || action === "swing-buy";
}

function isSellAction(action: JournalAction): boolean {
  return action === "sell" || action === "trim" || action === "swing-sell";
}

function tickerFromTxn(txn: RawTransaction): string | null {
  const exact = lookupTicker(txn.description)?.ticker;
  if (exact) return exact.toUpperCase();
  const desc = txn.description.trim();
  let bestKey = "";
  for (const key of Object.keys(TICKER_MAP)) {
    if (desc === key || desc.startsWith(`${key} `) || desc.startsWith(`${key},`)) {
      if (key.length > bestKey.length) bestKey = key;
    }
  }
  return bestKey ? (TICKER_MAP[bestKey]!.ticker.toUpperCase()) : null;
}

function txnSideMatches(action: JournalAction, txn: RawTransaction): boolean {
  const v = txn.valueGbp ?? 0;
  if (isBuyAction(action)) return v < 0;
  if (isSellAction(action)) return v > 0;
  return false;
}

export function matchJournalToClearance(
  entry: JournalEntry,
  clearances: ClearanceRecord[],
  usedIds: Set<string>,
): ClearanceRecord | null {
  if (entry.clearanceId) {
    return clearances.find((c) => c.id === entry.clearanceId) ?? null;
  }
  if (entry.action === "hold") return null;
  const candidates = clearances.filter((c) => {
    if (usedIds.has(c.id)) return false;
    if (c.symbol.toUpperCase() !== entry.symbol.toUpperCase()) return false;
    if (c.owner && entry.owner && c.owner !== entry.owner) return false;
    if (c.state !== "requested" && c.state !== "granted") return false;
    return actionMatchesIntent(entry.action, c.intent);
  });
  candidates.sort((a, b) =>
    daysApart(journalDay(a.requestedAt), journalDay(entry.createdAt)) -
    daysApart(journalDay(b.requestedAt), journalDay(entry.createdAt)),
  );
  const best = candidates[0];
  if (!best) return null;
  if (
    daysApart(journalDay(best.requestedAt), journalDay(entry.createdAt)) >
    MATCH_WINDOW_DAYS
  ) {
    return null;
  }
  return best;
}

export function matchJournalToHl(
  entry: JournalEntry,
  txns: RawTransaction[],
  usedRefs: Set<string>,
): RawTransaction | null {
  if (entry.hlReference) {
    return txns.find((t) => t.reference === entry.hlReference) ?? null;
  }
  if (entry.action === "hold") return null;
  const candidates = txns.filter((t) => {
    if (!t.reference || usedRefs.has(t.reference)) return false;
    if (!t.tradeDate) return false;
    if (tickerFromTxn(t) !== entry.symbol.toUpperCase()) return false;
    if (!txnSideMatches(entry.action, t)) return false;
    return daysApart(t.tradeDate, journalDay(entry.createdAt)) <= MATCH_WINDOW_DAYS;
  });
  candidates.sort(
    (a, b) =>
      daysApart(a.tradeDate ?? "", journalDay(entry.createdAt)) -
      daysApart(b.tradeDate ?? "", journalDay(entry.createdAt)),
  );
  return candidates[0] ?? null;
}

export function applyJournalMatches(
  entries: JournalEntry[],
  clearances: ClearanceRecord[],
  txns: RawTransaction[],
  asOf: string = currentDate(),
): JournalMatchResult {
  const usedClearance = new Set(
    entries.map((e) => e.clearanceId).filter((id): id is string => Boolean(id)),
  );
  const usedRefs = new Set(
    entries.map((e) => e.hlReference).filter((r): r is string => Boolean(r)),
  );
  let journalLinked = 0;
  let hlLinked = 0;
  let clearancesMarkedTraded = 0;
  const nextClearances = [...clearances];

  const nextEntries = entries.map((entry) => {
    let row = entry;
    const clr = matchJournalToClearance(row, nextClearances, usedClearance);
    if (clr && !row.clearanceId) {
      usedClearance.add(clr.id);
      row = { ...row, clearanceId: clr.id, updatedAt: new Date().toISOString() };
      journalLinked += 1;
    }
    const txn = matchJournalToHl(row, txns, usedRefs);
    if (txn && !row.hlReference) {
      usedRefs.add(txn.reference);
      row = { ...row, hlReference: txn.reference, updatedAt: new Date().toISOString() };
      hlLinked += 1;
    }
    const linkedId = row.clearanceId;
    if (linkedId && row.hlReference) {
      const idx = nextClearances.findIndex((c) => c.id === linkedId);
      const rec = idx >= 0 ? nextClearances[idx] : null;
      if (rec && rec.state !== "traded" && rec.state !== "cancelled") {
        nextClearances[idx] = {
          ...rec,
          state: "traded",
          tradedAt: asOf,
          updatedAt: new Date().toISOString(),
        };
        clearancesMarkedTraded += 1;
      }
    }
    return row;
  });

  return {
    entries: nextEntries,
    clearances: nextClearances,
    journalLinked,
    hlLinked,
    clearancesMarkedTraded,
  };
}

export function journalReviewDue(
  entry: JournalEntry,
  asOf: string = currentDate(),
): { daysOverdue: number } | null {
  if (entry.outcome !== "pending") return null;
  const due = entry.reviewOn;
  if (!due) return null;
  if (due > asOf) return null;
  return { daysOverdue: daysApart(due, asOf) };
}
