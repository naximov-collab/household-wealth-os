/**
 * Weekly-candle verdicts for holdings, read by the Worker from its own daily
 * bars after each nightly tape refresh. The desktop scan covers ~1,200 names
 * when the home computer runs; this keeps the household's own holdings current
 * every weeknight whether it runs or not.
 */

import { finishedBars, longCandleRead } from "@investment-tracker/engine";
import type { ScoutCandleKind, ScoutCandleRow, ScoutCandleScan } from "./candleScan";
import type { TapeSeries } from "./tape";

export type HeldWeeklyRow = ScoutCandleRow & {
  /** Last daily bar the read used (YYYY-MM-DD). */
  asOf: string;
  weeks: number;
};

function round(n: number | null, places: number): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/** One holding's weekly read from its daily bars. Null when history is too short. */
export function heldWeeklyFromSeries(series: TapeSeries): HeldWeeklyRow | null {
  // The tape refreshes through the day; read finished sessions only.
  const bars = finishedBars(series.symbol, series.bars);
  if (bars.length === 0) return null;
  const read = longCandleRead(bars);
  if (!read) return null;
  return {
    symbol: series.symbol.toUpperCase(),
    kind: read.kind as ScoutCandleKind,
    weeklyRsi: round(read.weeklyRsi, 1),
    eightWeekReturn: round(read.eightWeekReturn, 4),
    belowHigh3y: round(read.belowHigh3y, 4),
    above40w: read.above40w,
    asOf: bars[bars.length - 1]![0],
    weeks: read.weeks,
  };
}

/** Read and store verdicts for the refreshed series that are holdings. */
export async function updateHeldWeekly(
  db: D1Database,
  refreshed: TapeSeries[],
): Promise<number> {
  if (refreshed.length === 0) return 0;
  const heldRows = await db
    .prepare(`SELECT symbol FROM symbols WHERE source = 'held'`)
    .all<{ symbol: string }>();
  const held = new Set((heldRows.results ?? []).map((r) => r.symbol.toUpperCase()));
  const now = new Date().toISOString();
  let written = 0;
  for (const series of refreshed) {
    if (!held.has(series.symbol.toUpperCase())) continue;
    const row = heldWeeklyFromSeries(series);
    if (!row) continue;
    await db
      .prepare(
        `INSERT INTO held_weekly
           (symbol, as_of, kind, weekly_rsi, eight_week_return, below_high_3y, above_40w, weeks, computed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(symbol) DO UPDATE SET
           as_of = excluded.as_of, kind = excluded.kind, weekly_rsi = excluded.weekly_rsi,
           eight_week_return = excluded.eight_week_return, below_high_3y = excluded.below_high_3y,
           above_40w = excluded.above_40w, weeks = excluded.weeks, computed_at = excluded.computed_at`,
      )
      .bind(
        row.symbol,
        row.asOf,
        row.kind,
        row.weeklyRsi,
        row.eightWeekReturn,
        row.belowHigh3y,
        row.above40w == null ? null : row.above40w ? 1 : 0,
        row.weeks,
        now,
      )
      .run();
    written += 1;
  }
  // Sold names drop out, so their old verdicts never resurface.
  await db
    .prepare(
      `DELETE FROM held_weekly WHERE symbol NOT IN (SELECT symbol FROM symbols WHERE source = 'held')`,
    )
    .run();
  return written;
}

export async function readHeldWeekly(db: D1Database): Promise<HeldWeeklyRow[]> {
  const rows = await db
    .prepare(
      `SELECT symbol, as_of, kind, weekly_rsi, eight_week_return, below_high_3y, above_40w, weeks
       FROM held_weekly`,
    )
    .all<{
      symbol: string;
      as_of: string;
      kind: string;
      weekly_rsi: number | null;
      eight_week_return: number | null;
      below_high_3y: number | null;
      above_40w: number | null;
      weeks: number;
    }>();
  return (rows.results ?? []).map((r) => ({
    symbol: r.symbol.toUpperCase(),
    kind: r.kind as ScoutCandleKind,
    weeklyRsi: r.weekly_rsi,
    eightWeekReturn: r.eight_week_return,
    belowHigh3y: r.below_high_3y,
    above40w: r.above_40w == null ? null : r.above_40w === 1,
    asOf: r.as_of,
    weeks: r.weeks,
  }));
}

type MergedScan = {
  scan: ScoutCandleScan;
  /** The scan day behind each row, so an alert names the read it came from. */
  asOfBySymbol: Map<string, string>;
};

/**
 * Newest read per symbol: the Worker's holdings read replaces the desktop
 * scan's row when its last bar is later. Null when neither source has rows.
 */
export function mergeHeldWeekly(
  desktop: ScoutCandleScan | null,
  held: readonly HeldWeeklyRow[],
): MergedScan | null {
  const bySymbol = new Map<string, ScoutCandleRow>();
  const asOfBySymbol = new Map<string, string>();
  const desktopDay = (desktop?.asOf ?? "").slice(0, 10);
  for (const row of desktop?.rows ?? []) {
    bySymbol.set(row.symbol, row);
    asOfBySymbol.set(row.symbol, desktopDay);
  }
  for (const row of held) {
    const current = asOfBySymbol.get(row.symbol);
    if (current && current >= row.asOf) continue;
    const { asOf, weeks, ...rest } = row;
    const scanRow: ScoutCandleRow = weeks < 40 ? { ...rest, shortHistoryWeeks: weeks } : rest;
    bySymbol.set(row.symbol, scanRow);
    asOfBySymbol.set(row.symbol, asOf);
  }
  if (bySymbol.size === 0) return null;
  const newest = [...asOfBySymbol.values()].reduce((a, b) => (b > a ? b : a), "");
  return {
    // Everything else the desktop published (evidence, daily reads, swing, daily signals, the lab) carries over.
    scan: {
      ...(desktop ?? {}),
      asOf: newest,
      scanned: Math.max(desktop?.scanned ?? 0, bySymbol.size),
      rows: [...bySymbol.values()],
    },
    asOfBySymbol,
  };
}
