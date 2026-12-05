/**
 * Looking back at your own trades: what each share did after you bought or
 * sold it, against its own market's index fund (S&P 500, FTSE 100 or STOXX
 * Europe 600), dividends included, and how the chart looked on the day you
 * bought. Descriptive only: a few hundred trades show what worked for you,
 * they cannot prove a rule, and nothing here feeds the scanner.
 */

import type { PortfolioEvent } from "@investment-tracker/engine";
import type { TickerMeta } from "@investment-tracker/shared";
import { totalReturnSeries, type LongHistory } from "@/features/markets/lib/longHistory";
import { marketFundFor } from "@/features/markets/lib/performancePrices";

/** Weeks ahead the outcome is measured over. */
const HORIZONS = { m3: 13, m6: 26, m12: 52 } as const;

export type TradeOutcome = {
  stock: string;
  ticker: string;
  kind: "BUY" | "SELL";
  date: string;
  /** What the share did against its market over the next 3, 6 and 12 months (null when not yet that long). */
  vs: { m3: number | null; m6: number | null; m12: number | null };
  /** Over the next 12 months: the share's own total return and its market's (null when not yet a year). */
  year: { share: number; market: number } | null;
  /** On the day: total return over the year to a month before (null without a year of history). */
  mom: number | null;
  /** On the day: above its 40-week average. */
  aboveAvg: boolean | null;
  /** On the day: how far below its 52-week high. */
  offHigh: number | null;
};

type Series = Array<{ date: string; price: number }>;

/** First index at or after `day`, within 10 days, else -1. */
function indexFrom(series: Series, day: string): number {
  const limit = new Date(Date.parse(`${day}T00:00:00Z`) + 10 * 86_400_000).toISOString().slice(0, 10);
  for (let i = 0; i < series.length; i++) {
    if (series[i]!.date >= day) return series[i]!.date <= limit ? i : -1;
  }
  return -1;
}

function forward(series: Series, i: number, weeks: number): number | null {
  const j = i + weeks;
  return j < series.length && series[i]!.price > 0 ? series[j]!.price / series[i]!.price - 1 : null;
}

/** The market fund's return over the same dates as the share's. */
function marketOver(market: Series, from: string, to: string): number | null {
  const a = indexFrom(market, from);
  const b = indexFrom(market, to);
  return a < 0 || b < 0 || b <= a ? null : market[b]!.price / market[a]!.price - 1;
}

/**
 * Every buy and sell with a price history, one per stock, day and side
 * (an ISA and a SIPP buy on the same day count once).
 */
export function tradeOutcomes(
  events: readonly PortfolioEvent[],
  stockToMeta: Record<string, TickerMeta | null>,
  history: Record<string, LongHistory>,
): { outcomes: TradeOutcome[]; unpriced: string[] } {
  const seen = new Set<string>();
  const unpriced = new Set<string>();
  const tr = new Map<string, Series>();
  const seriesFor = (ticker: string): Series | null => {
    if (!tr.has(ticker)) {
      const h = history[ticker];
      tr.set(ticker, h ? totalReturnSeries(h) : []);
    }
    const s = tr.get(ticker)!;
    return s.length > 0 ? s : null;
  };
  const outcomes: TradeOutcome[] = [];
  for (const e of events) {
    if (e.kind !== "BUY" && e.kind !== "SELL") continue;
    const key = `${e.stock}|${e.dt}|${e.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ticker = stockToMeta[e.stock]?.ticker;
    const share = ticker ? seriesFor(ticker) : null;
    const market = ticker ? seriesFor(marketFundFor(ticker)) : null;
    if (!ticker || !share || !market) {
      unpriced.add(e.stock);
      continue;
    }
    const i = indexFrom(share, e.dt);
    if (i < 0) {
      unpriced.add(e.stock);
      continue;
    }
    const vsOver = (weeks: number): number | null => {
      const f = forward(share, i, weeks);
      if (f == null) return null;
      const m = marketOver(market, share[i]!.date, share[i + weeks]!.date);
      return m == null ? null : f - m;
    };
    const f12 = forward(share, i, HORIZONS.m12);
    const m12 = f12 == null ? null : marketOver(market, share[i]!.date, share[i + HORIZONS.m12]!.date);
    let avg: number | null = null;
    if (i >= 39) {
      let sum = 0;
      for (let k = i - 39; k <= i; k++) sum += share[k]!.price;
      avg = sum / 40;
    }
    let high = 0;
    for (let k = Math.max(0, i - 51); k <= i; k++) high = Math.max(high, share[k]!.price);
    outcomes.push({
      stock: e.stock,
      ticker,
      kind: e.kind,
      date: e.dt,
      vs: { m3: vsOver(HORIZONS.m3), m6: vsOver(HORIZONS.m6), m12: vsOver(HORIZONS.m12) },
      year: f12 != null && m12 != null ? { share: f12, market: m12 } : null,
      mom: i >= 52 ? share[i - 4]!.price / share[i - 52]!.price - 1 : null,
      aboveAvg: avg == null ? null : share[i]!.price >= avg,
      offHigh: high > 0 ? 1 - share[i]!.price / high : null,
    });
  }
  return { outcomes, unpriced: [...unpriced].sort() };
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export type OwnTradesSummary = {
  buys: { measured: number; beat: number; median: number | null };
  sells: { measured: number; keptRising: number };
  /** Winning buys (beat the market over 12 months) against the rest, on the day bought. */
  profile: {
    winners: { n: number; mom: number | null; aboveAvg: number | null; offHigh: number | null };
    others: { n: number; mom: number | null; aboveAvg: number | null; offHigh: number | null };
  };
  best: TradeOutcome[];
  worst: TradeOutcome[];
};

export function summariseOwnTrades(outcomes: readonly TradeOutcome[]): OwnTradesSummary {
  const buys = outcomes.filter((o) => o.kind === "BUY" && o.vs.m12 != null);
  const sells = outcomes.filter((o) => o.kind === "SELL" && o.vs.m12 != null);
  const winners = buys.filter((o) => o.vs.m12! > 0);
  const others = buys.filter((o) => o.vs.m12! <= 0);
  const traits = (set: TradeOutcome[]) => {
    const withAvg = set.filter((o) => o.aboveAvg != null);
    return {
      n: set.length,
      mom: median(set.map((o) => o.mom).filter((x): x is number => x != null)),
      aboveAvg: withAvg.length ? withAvg.filter((o) => o.aboveAvg).length / withAvg.length : null,
      offHigh: median(set.map((o) => o.offHigh).filter((x): x is number => x != null)),
    };
  };
  const ranked = [...buys].sort((a, b) => b.vs.m12! - a.vs.m12!);
  return {
    buys: { measured: buys.length, beat: winners.length, median: median(buys.map((o) => o.vs.m12!)) },
    sells: { measured: sells.length, keptRising: sells.filter((o) => o.vs.m12! > 0).length },
    profile: { winners: traits(winners), others: traits(others) },
    best: ranked.slice(0, 5),
    worst: ranked.slice(-5).reverse(),
  };
}

/** Share of the total gain that came from the three biggest contributors (null without a gain). */
export function topThreeShare(gains: readonly number[]): number | null {
  const total = gains.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  const top = [...gains].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  return top / total;
}
