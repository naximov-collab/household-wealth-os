/**
 * The market scanner's ranking: every share ranked on 12-1 month momentum
 * (total return from a year ago to a month ago, dividends in), as a
 * percentile within its own market, then pooled across markets. A short list
 * of the top names is kept with a buffer, so it changes only when a share has
 * really moved: a share joins at rank `joinWithin` or better and leaves only
 * when it drops below `keepWithin`.
 *
 * Pure and shared: the nightly backtest (scripts/scout-scanner-backtest.mjs)
 * and the nightly scan use these same functions, so what is tested is what is
 * shown. Bars are `[day, o, h, l, c, v]`, oldest first.
 */

import type { DailyBar } from "./tape.js";

export type Dividend = { date: string; amount: number };

/** Sessions in a year and a month. */
const YEAR = 252;
const MONTH = 21;
/** A daily move beyond this is treated as a bad print, not a price. */
const GLITCH_MOVE = 0.5;
/**
 * A dividend above this share of the price is a bad record (an unadjusted
 * amount after a reverse split, or the wrong unit), not a payout.
 */
const MAX_DIVIDEND_SHARE = 0.25;

/**
 * Total-return index (close with dividends reinvested on the pay date) and,
 * per bar, how many bad prints occurred up to it, so a window can be checked
 * in O(1).
 */
export function totalReturnIndex(
  bars: readonly DailyBar[],
  dividends: readonly Dividend[] = [],
): { tr: number[]; badUpTo: number[] } {
  // Dividends paid after the previous bar, up to and including this one (as totalReturn counts them).
  const divs = dividends
    .filter((d) => Number.isFinite(d.amount) && d.amount > 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  let next = 0;
  const tr: number[] = [];
  const badUpTo: number[] = [];
  let level = 1;
  let bad = 0;
  for (let i = 0; i < bars.length; i++) {
    const day = bars[i]![0];
    let paid = 0;
    while (next < divs.length && divs[next]!.date <= day) {
      if (i > 0) paid += divs[next]!.amount;
      next += 1;
    }
    const c = bars[i]![4];
    const prev = i > 0 ? bars[i - 1]![4] : null;
    if (prev != null && prev > 0 && paid > prev * MAX_DIVIDEND_SHARE) paid = 0;
    let step = 1;
    if (!(c > 0)) bad += 1;
    else if (prev != null && prev > 0) {
      step = (c + paid) / prev;
      if (Math.abs(c / prev - 1) > GLITCH_MOVE) {
        bad += 1;
        step = 1;
      }
    }
    level *= step;
    tr.push(level);
    badUpTo.push(bad);
  }
  return { tr, badUpTo };
}

/**
 * 12-1 momentum at bar i: total return from bar i-252 to bar i-21. Null
 * without a clean year of history behind it. Uses nothing after bar i-21.
 */
export function momentum121At(index: { tr: number[]; badUpTo: number[] }, i: number): number | null {
  const from = i - YEAR;
  const to = i - MONTH;
  if (from < 0 || to >= index.tr.length) return null;
  if (index.badUpTo[to]! - index.badUpTo[from]! > 0) return null;
  const a = index.tr[from]!;
  const b = index.tr[to]!;
  return a > 0 ? b / a - 1 : null;
}

/** 12-1 momentum on the latest bar. */
export function momentum121(bars: readonly DailyBar[], dividends: readonly Dividend[] = []): number | null {
  return momentum121At(totalReturnIndex(bars, dividends), bars.length - 1);
}

/** Sessions a tradability check averages over. */
const LIQUIDITY_WINDOW = 63;
/** Fewest major currency units a share must trade on an average day. */
const MIN_TRADED_VALUE = 1_000_000;
/** Lowest price, in major units, a share may trade at. */
const MIN_PRICE = 1;

/**
 * Whether a share could sensibly be bought at bar i: a price of at least 1
 * (dollar, pound, euro) and at least 1 million of it traded on an average day
 * over the last quarter. London prices are in pence (`pence: true`). A
 * series with no volume at all passes on price alone.
 */
export function tradableAt(bars: readonly DailyBar[], i: number, opts: { pence?: boolean } = {}): boolean {
  const unit = opts.pence ? 100 : 1;
  const close = bars[i]?.[4];
  if (!(close != null && close / unit >= MIN_PRICE)) return false;
  const value = averageTradedValue(bars, i, opts);
  return value == null || value >= MIN_TRADED_VALUE;
}

/**
 * Average value traded per session over the last quarter to bar i, in major
 * currency units; null when the series carries no volume.
 */
export function averageTradedValue(bars: readonly DailyBar[], i: number, opts: { pence?: boolean } = {}): number | null {
  const unit = opts.pence ? 100 : 1;
  const from = Math.max(0, i - LIQUIDITY_WINDOW + 1);
  let value = 0;
  let withVolume = 0;
  for (let k = from; k <= i; k++) {
    const v = bars[k]![5];
    if (Number.isFinite(v) && v > 0) {
      value += (bars[k]![4] / unit) * v;
      withVolume += 1;
    }
  }
  return withVolume === 0 ? null : value / (i - from + 1);
}

/** Share of each market, by traded value on the day, too small to rank. */
export const SMALLEST_SHARE_LEFT_OUT = 0.4;

/**
 * Keeps the rows large enough on the day: within each market, at or above
 * the traded-value percentile `SMALLEST_SHARE_LEFT_OUT`. Ranking only shares
 * that were large at the time keeps a backtest on today's index members from
 * quietly favouring small names that later rose into the index. Rows without
 * a traded value are kept.
 */
export function largeAtTheTime<T extends { market: string; value: number | null }>(rows: readonly T[]): T[] {
  const byMarket = new Map<string, number[]>();
  for (const r of rows) {
    if (r.value == null) continue;
    const list = byMarket.get(r.market) ?? [];
    list.push(r.value);
    byMarket.set(r.market, list);
  }
  const floor = new Map<string, number>();
  for (const [market, values] of byMarket) {
    const sorted = values.sort((a, b) => a - b);
    floor.set(market, sorted[Math.floor(sorted.length * SMALLEST_SHARE_LEFT_OUT)] ?? 0);
  }
  return rows.filter((r) => r.value == null || r.value >= (floor.get(r.market) ?? 0));
}

export type RankInput = { symbol: string; market: string; mom: number };
export type Ranked = RankInput & {
  /** Percentile within its own market, 0 (worst) to 1 (best). */
  pct: number;
  /** Position in the pooled ranking, 1 = best. */
  rank: number;
};

/** Fewest scored names a market needs before it is ranked. */
const MIN_PER_MARKET = 20;

/**
 * Percentile within each market (ties share the mean), pooled and sorted
 * best first. A market with too few names is left out.
 */
export function rankPool(rows: readonly RankInput[], minPerMarket = MIN_PER_MARKET): Ranked[] {
  const byMarket = new Map<string, RankInput[]>();
  for (const r of rows) {
    if (!Number.isFinite(r.mom)) continue;
    const list = byMarket.get(r.market) ?? [];
    list.push(r);
    byMarket.set(r.market, list);
  }
  const out: Array<RankInput & { pct: number }> = [];
  for (const list of byMarket.values()) {
    if (list.length < minPerMarket) continue;
    const order = [...list].sort((a, b) => a.mom - b.mom);
    let k = 0;
    while (k < order.length) {
      let e = k;
      while (e + 1 < order.length && order[e + 1]!.mom === order[k]!.mom) e += 1;
      const pct = (k + e) / 2 / (order.length - 1);
      for (let q = k; q <= e; q++) out.push({ ...order[q]!, pct });
      k = e + 1;
    }
  }
  out.sort((a, b) => b.pct - a.pct || b.mom - a.mom || a.symbol.localeCompare(b.symbol));
  return out.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Where a share stands in a pooled ranking of `size`, as a percentile of the pool. */
export function poolPercentile(rank: number, size: number): number {
  return size > 1 ? (rank - 1) / (size - 1) : 0;
}

export type ListRules = {
  /** How many shares the list holds. */
  size: number;
  /** A share joins at this rank or better… */
  joinWithin: number;
  /** …and leaves only when it drops below this rank. */
  keepWithin: number;
};

export const SCANNER_RULES: ListRules = { size: 10, joinWithin: 10, keepWithin: 30 };

/**
 * One day's list from yesterday's and today's ranking. Members that fell
 * below `keepWithin`, dropped out of the ranking, or are in `forceOut` (a
 * tested sell) leave; the best-ranked non-members inside `joinWithin` fill
 * the free places.
 */
export function stepList(
  previous: readonly string[],
  ranked: readonly Ranked[],
  rules: ListRules = SCANNER_RULES,
  forceOut: ReadonlySet<string> = new Set(),
): { members: string[]; joined: string[]; left: string[] } {
  const rankOf = new Map(ranked.map((r) => [r.symbol, r.rank]));
  const kept = previous.filter((s) => {
    const rank = rankOf.get(s);
    return rank != null && rank <= rules.keepWithin && !forceOut.has(s);
  });
  const left = previous.filter((s) => !kept.includes(s));
  const members = [...kept];
  const joined: string[] = [];
  for (const r of ranked) {
    if (members.length >= rules.size || r.rank > rules.joinWithin) break;
    if (members.includes(r.symbol) || forceOut.has(r.symbol)) continue;
    members.push(r.symbol);
    joined.push(r.symbol);
  }
  return { members, joined, left };
}

/**
 * Today's list: the scanner lab's live buffered list when it has one,
 * otherwise the top `size` of today's ranking. Upper-case tickers.
 */
export function todaysList(
  labHoldings: readonly string[] | null | undefined,
  ranked: readonly { symbol: string; rank: number }[],
  rules: ListRules = SCANNER_RULES,
): string[] {
  const list =
    labHoldings && labHoldings.length > 0
      ? [...labHoldings]
      : ranked.filter((r) => r.rank <= rules.size).map((r) => r.symbol);
  return list.map((s) => s.toUpperCase());
}

/** The tested "momentum faded" exit: the share fell into the bottom 30% of the ranking. */
const FADED_BELOW_SHARE = 0.7;

export type MomentumStatus = "strong" | "fine" | "faded";

/** Where a ranked share stands: in the list's keep zone, in the middle, or faded to the bottom 30%. */
export function momentumStatus(rank: number, pool: number, rules: ListRules = SCANNER_RULES): MomentumStatus {
  if (rank <= rules.keepWithin) return "strong";
  return pool > 0 && rank / pool > FADED_BELOW_SHARE ? "faded" : "fine";
}

/** Rank bands the conviction score is calibrated on, as a share of the pool. */
export const RANK_BANDS = [
  { id: "top1", label: "Top 1%", upTo: 0.01 },
  { id: "top3", label: "Top 3%", upTo: 0.03 },
  { id: "top10", label: "Top 10%", upTo: 0.1 },
  { id: "top30", label: "Top 30%", upTo: 0.3 },
  { id: "rest", label: "Below the top 30%", upTo: 1 },
] as const;

export type RankBandId = (typeof RANK_BANDS)[number]["id"];

export function rankBand(rank: number, size: number): RankBandId {
  const share = size > 0 ? rank / size : 1;
  return (RANK_BANDS.find((b) => share <= b.upTo) ?? RANK_BANDS[RANK_BANDS.length - 1]!).id;
}

/** Prior worth this many cases at a coin flip, so thin patterns cannot claim extremes. */
const PRIOR_CASES = 100;

/**
 * Conviction 0–100: the share of similar past cases that went the claimed way,
 * pulled towards 50 by how few cases there are.
 */
export function convictionScore(hits: number, cases: number): number {
  if (!(cases >= 0) || !(hits >= 0)) return 50;
  return Math.round(((hits + PRIOR_CASES / 2) / (cases + PRIOR_CASES)) * 100);
}
