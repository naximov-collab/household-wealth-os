/**
 * Synced daily OHLCV tape in D1 — symbols only, no household amounts.
 * Cron refreshes a few stale rows per run; the client fills gaps via /api/tape.
 */

import { fetchYahooDailyBars, isYahooSymbol, type DailyBar } from "./yahoo";

export type SymbolSource = "held" | "closed" | "watch" | "benchmark";

export interface TapeSeries {
  symbol: string;
  currency: string | null;
  /** Compact `[day, o, h, l, c, v]` rows, oldest first. */
  bars: DailyBar[];
  updatedAt: string;
  source: "yahoo";
}

const BENCHMARK_SYMBOLS = ["VWRL.L", "VUAG.L"] as const;

/** Ensure the Performance benchmarks exist so cron has something to refresh. */
export async function ensureBenchmarkSymbols(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  for (const symbol of BENCHMARK_SYMBOLS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO symbols (symbol, source, updated_at) VALUES (?, 'benchmark', ?)`,
      )
      .bind(symbol, now)
      .run();
  }
}

export async function readTapeSeries(
  db: D1Database,
  symbol: string,
): Promise<TapeSeries | null> {
  if (!isYahooSymbol(symbol)) return null;
  const row = await db
    .prepare(`SELECT symbol, series, currency, updated_at FROM bars WHERE symbol = ?`)
    .bind(symbol)
    .first<{
      symbol: string;
      series: string;
      currency: string | null;
      updated_at: string;
    }>();
  if (!row) return null;
  let bars: DailyBar[];
  try {
    bars = JSON.parse(row.series) as DailyBar[];
  } catch {
    return null;
  }
  if (!Array.isArray(bars) || bars.length === 0) return null;
  return {
    symbol: row.symbol,
    currency: row.currency,
    bars,
    updatedAt: row.updated_at,
    source: "yahoo",
  };
}

/** Merge fetched bars into any existing series (by day key) and write D1. */
export async function writeTapeSeries(
  db: D1Database,
  symbol: string,
  bars: DailyBar[],
  currency: string | null,
): Promise<TapeSeries | null> {
  if (!isYahooSymbol(symbol) || bars.length === 0) return null;
  const existing = await readTapeSeries(db, symbol);
  const byDay = new Map<string, DailyBar>();
  for (const b of existing?.bars ?? []) byDay.set(b[0], b);
  for (const b of bars) byDay.set(b[0], b);
  const merged = [...byDay.values()].sort((a, b) => a[0].localeCompare(b[0]));
  const updatedAt = new Date().toISOString();
  const series = JSON.stringify(merged);
  await db
    .prepare(
      `INSERT INTO bars (symbol, series, currency, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(symbol) DO UPDATE SET
         series = excluded.series,
         currency = excluded.currency,
         updated_at = excluded.updated_at`,
    )
    .bind(symbol, series, currency, updatedAt)
    .run();
  await db
    .prepare(`UPDATE symbols SET updated_at = ? WHERE symbol = ?`)
    .bind(updatedAt, symbol)
    .run();
  return {
    symbol,
    currency,
    bars: merged,
    updatedAt,
    source: "yahoo",
  };
}

/** Refresh one symbol from Yahoo into D1. Returns null when Yahoo has nothing. */
export async function refreshSymbolTape(
  db: D1Database,
  symbol: string,
  range: "1y" | "2y" | "5y" = "5y",
): Promise<TapeSeries | null> {
  if (!isYahooSymbol(symbol)) return null;
  // Tape-only names (a chart opened on Scout) get the lowest label, and an
  // existing row is never relabelled — that used to turn every held name into 'benchmark'.
  await db
    .prepare(`INSERT OR IGNORE INTO symbols (symbol, source, updated_at) VALUES (?, 'closed', ?)`)
    .bind(symbol, new Date().toISOString())
    .run();
  const fetched = await fetchYahooDailyBars(symbol, range);
  if (!fetched || fetched.bars.length === 0) return null;
  return writeTapeSeries(db, symbol, fetched.bars, fetched.currency);
}

/** A symbol refreshed within this long is done for the night. */
const FRESH_FOR_MS = 18 * 3_600_000;

/**
 * What the nightly cron refreshes next: anything not refreshed in the last
 * 18 hours before anything already fresh, then held names, watched ones
 * (price-rule tickers), the two benchmarks, then closed ones, stalest first. Without the
 * freshness step the held names were refreshed over and over and watched
 * tickers never, so their price rules were never checked.
 */
export async function listStaleSymbols(
  db: D1Database,
  limit: number,
  now: Date = new Date(),
): Promise<string[]> {
  const n = Math.max(1, Math.min(limit, 10));
  const freshSince = new Date(now.getTime() - FRESH_FOR_MS).toISOString();
  const rows = await db
    .prepare(
      `SELECT s.symbol AS symbol
       FROM symbols s
       LEFT JOIN bars b ON b.symbol = s.symbol
       ORDER BY
         CASE WHEN COALESCE(b.updated_at, '') >= ? THEN 1 ELSE 0 END,
         CASE s.source
           WHEN 'held' THEN 0
           WHEN 'watch' THEN 1
           WHEN 'benchmark' THEN 2
           ELSE 3
         END,
         COALESCE(b.updated_at, s.updated_at, '1970-01-01') ASC
       LIMIT ?`,
    )
    .bind(freshSince, n)
    .all<{ symbol: string }>();
  return (rows.results ?? []).map((r) => r.symbol).filter(isYahooSymbol);
}

/**
 * Cron body: seed benchmarks, refresh up to `batch` stalest symbols.
 * Kept small for the free 10 ms CPU budget.
 */
export async function runTapeCron(
  db: D1Database,
  batch = 3,
): Promise<{ refreshed: string[]; failed: string[]; series: TapeSeries[] }> {
  await ensureBenchmarkSymbols(db);
  const targets = await listStaleSymbols(db, batch);
  const refreshed: string[] = [];
  const failed: string[] = [];
  const series: TapeSeries[] = [];
  for (const symbol of targets) {
    // Prefer a short window once we already have history (cheaper Yahoo body).
    const existing = await readTapeSeries(db, symbol);
    const range = existing && existing.bars.length > 200 ? "1y" : "5y";
    const out = await refreshSymbolTape(db, symbol, range);
    if (out) {
      refreshed.push(symbol);
      series.push(out);
    } else failed.push(symbol);
  }
  return { refreshed, failed, series };
}

/** After tape refresh, evaluate symbol-level alert rules for updated symbols. */
export async function runTapeCronWithAlerts<R extends { inserted: number }>(
  db: D1Database,
  batch = 3,
  evaluateAlerts: (symbols: string[]) => Promise<R>,
): Promise<{ refreshed: string[]; failed: string[]; series: TapeSeries[]; alerts: R }> {
  const tape = await runTapeCron(db, batch);
  const alerts = await evaluateAlerts(tape.refreshed);
  return { ...tape, alerts };
}

/** Filter bars to those on or after `since` (inclusive ISO day). */
export function barsSince(bars: DailyBar[], since: string | null): DailyBar[] {
  if (!since) return bars;
  return bars.filter((b) => b[0] >= since);
}
