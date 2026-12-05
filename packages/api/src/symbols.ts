/**
 * Household symbol registry — held / watch / closed / benchmark tickers only.
 * Quantities stay in the encrypted blob; this table drives cron priority.
 */

import { isYahooSymbol } from "./yahoo";
import type { SymbolSource } from "./tape";

export type SymbolSyncEntry = {
  symbol: string;
  source: SymbolSource;
};

const MAX_SYNC = 120;

/** Held beats watch beats benchmark beats closed when one list names a symbol twice. */
function rank(s: SymbolSource): number {
  return s === "held" ? 0 : s === "watch" ? 1 : s === "benchmark" ? 2 : 3;
}

/**
 * The client sends the whole household list (held / watch / closed / benchmark).
 * Listed symbols take exactly that label; names no longer held or watched drop
 * to closed, so market-hours alerts follow the real book. A list with no held
 * name (a device that has not loaded the book yet) never demotes anything.
 */
export async function syncSymbols(
  db: D1Database,
  entries: SymbolSyncEntry[],
): Promise<{ upserted: number; demoted: number }> {
  const seen = new Map<string, SymbolSource>();
  for (const row of entries) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!isYahooSymbol(symbol)) continue;
    const prev = seen.get(symbol);
    if (!prev || rank(row.source) < rank(prev)) seen.set(symbol, row.source);
  }
  const now = new Date().toISOString();
  const kept = [...seen.entries()].slice(0, MAX_SYNC);
  for (const [symbol, source] of kept) {
    await db
      .prepare(
        `INSERT INTO symbols (symbol, source, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(symbol) DO UPDATE SET source = excluded.source, updated_at = excluded.updated_at`,
      )
      .bind(symbol, source, now)
      .run();
  }
  let demoted = 0;
  if (kept.some(([, source]) => source === "held")) {
    const res = await db
      .prepare(
        `UPDATE symbols SET source = 'closed', updated_at = ?
         WHERE source IN ('held', 'watch')
           AND symbol NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(now, JSON.stringify(kept.map(([symbol]) => symbol)))
      .run();
    demoted = Number(res.meta?.changes ?? 0);
  }
  return { upserted: kept.length, demoted };
}

export type ListedSymbol = {
  symbol: string;
  source: SymbolSource;
  updatedAt: string;
};

/** Household symbol registry for Settings / transparency. */
export async function listSymbols(
  db: D1Database,
  limit = 80,
): Promise<ListedSymbol[]> {
  const rows = await db
    .prepare(
      `SELECT symbol, source, updated_at AS updatedAt
       FROM symbols
       ORDER BY
         CASE source
           WHEN 'held' THEN 0
           WHEN 'watch' THEN 1
           WHEN 'closed' THEN 2
           ELSE 3
         END,
         symbol ASC
       LIMIT ?`,
    )
    .bind(Math.min(limit, 120))
    .all<{ symbol: string; source: SymbolSource; updatedAt: string }>();
  return rows.results ?? [];
}
