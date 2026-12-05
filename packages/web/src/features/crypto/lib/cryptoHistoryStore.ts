/**
 * Stored weekly GBP closes per coin (`wealth-os-crypto-history-v1`). Rows are
 * refreshed once a week from Yahoo and keep weeks that have fallen out of the
 * fetch window, so the history only grows. A coin Yahoo cannot price keeps an
 * empty row, which is what spaces its retries out to once a week too.
 * Live bag only — Demo never writes.
 */

import { weekOf, type WeeklyPoint } from "@/features/crypto/lib/cryptoHistory";
import { defineBag } from "@/features/sync/bagStore";

export type CryptoHistoryRow = {
  /** The asset ticker, e.g. BTC — one row per coin. */
  id: string;
  asset: string;
  /** Yahoo symbol the closes came from. */
  symbol?: string;
  /** Parallel arrays, oldest first: Monday keys and GBP unit closes. */
  weeks: string[];
  gbp: number[];
  /** When this row was last refreshed — the weekly cadence keys off it. */
  updatedAt: string;
};

export type CryptoHistoryBag = {
  version: 1;
  updatedAt: string;
  series: CryptoHistoryRow[];
};

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

export function emptyCryptoHistory(): CryptoHistoryBag {
  return { version: 1, updatedAt: new Date().toISOString(), series: [] };
}

export const cryptoHistoryBag = defineBag<CryptoHistoryBag>({
  key: "wealth-os-crypto-history-v1",
  empty: emptyCryptoHistory,
  read: (p) => {
    const parsed = p as Partial<CryptoHistoryBag>;
    if (!Array.isArray(parsed.series)) return null;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      series: parsed.series.filter(
        (r): r is CryptoHistoryRow =>
          !!r &&
          typeof r.id === "string" &&
          typeof r.asset === "string" &&
          Array.isArray(r.weeks) &&
          Array.isArray(r.gbp) &&
          r.weeks.length === r.gbp.length &&
          typeof r.updatedAt === "string",
      ),
    };
  },
});

export const loadCryptoHistory = cryptoHistoryBag.load;
export const saveCryptoHistory = cryptoHistoryBag.save;

function rowPoints(row: CryptoHistoryRow): WeeklyPoint[] {
  const out: WeeklyPoint[] = [];
  for (let i = 0; i < row.weeks.length; i++) {
    const week = row.weeks[i];
    const gbp = row.gbp[i];
    if (WEEK_RE.test(week) && Number.isFinite(gbp) && gbp > 0) out.push({ week, gbp });
  }
  return out;
}

/** asset → weekly points, ready for the series builder. */
export function historyByAsset(bag: CryptoHistoryBag): Record<string, WeeklyPoint[]> {
  const out: Record<string, WeeklyPoint[]> = {};
  for (const row of bag.series) out[row.asset] = rowPoints(row);
  return out;
}

/** Merge fresh points into a coin's row: new weeks win, older weeks are kept. */
export function upsertCryptoHistory(
  bag: CryptoHistoryBag,
  asset: string,
  points: WeeklyPoint[],
  opts: { symbol?: string; now?: Date } = {},
): CryptoHistoryBag {
  const now = (opts.now ?? new Date()).toISOString();
  const prev = bag.series.find((r) => r.id === asset);
  const byWeek = new Map<string, number>();
  if (prev) for (const p of rowPoints(prev)) byWeek.set(p.week, p.gbp);
  for (const p of points) {
    if (WEEK_RE.test(p.week) && Number.isFinite(p.gbp) && p.gbp > 0) {
      byWeek.set(p.week, Number(p.gbp.toPrecision(7)));
    }
  }
  const weeks = [...byWeek.keys()].sort();
  const symbol = opts.symbol ?? prev?.symbol;
  const row: CryptoHistoryRow = {
    id: asset,
    asset,
    ...(symbol ? { symbol } : {}),
    weeks,
    gbp: weeks.map((w) => byWeek.get(w)!),
    updatedAt: now,
  };
  return {
    version: 1,
    updatedAt: now,
    series: [...bag.series.filter((r) => r.id !== asset), row].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  };
}

/** Drop coins no longer held so the shared bag stays small. */
export function pruneCryptoHistory(
  bag: CryptoHistoryBag,
  heldAssets: Iterable<string>,
): CryptoHistoryBag {
  const keep = new Set(heldAssets);
  const series = bag.series.filter((r) => keep.has(r.asset));
  return series.length === bag.series.length ? bag : { ...bag, series };
}

/** A row is due when it was last refreshed in an earlier week (or is missing). */
export function weeklyRefreshDue(
  row: CryptoHistoryRow | undefined,
  today = new Date(),
): boolean {
  if (!row) return true;
  const at = new Date(row.updatedAt);
  if (Number.isNaN(at.getTime())) return true;
  return weekOf(at) < weekOf(today);
}