/**
 * Journal and clearance links for a stock name or ticker.
 */

import { lookupTicker } from "@investment-tracker/shared";
import { loadClearances } from "@/features/markets/lib/clearanceStore";
import { loadJournal, type JournalEntry } from "@/features/markets/lib/journalStore";
import type { ClearanceRecord } from "@investment-tracker/engine";

export function tickerForStock(stock: string): string | null {
  const mapped = lookupTicker(stock)?.ticker;
  if (mapped) return mapped.toUpperCase();
  const trimmed = stock.trim().toUpperCase();
  return trimmed || null;
}

export function processLinksForStock(stock: string): {
  ticker: string | null;
  journal: JournalEntry | null;
  clearance: ClearanceRecord | null;
} {
  const ticker = tickerForStock(stock);
  const journal =
    loadJournal()
      .filter((j) => {
        if (!ticker) return false;
        return j.symbol.toUpperCase() === ticker;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const clearance =
    loadClearances()
      .filter((c) => ticker && c.symbol.toUpperCase() === ticker)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  return { ticker, journal, clearance };
}
