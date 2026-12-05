/**
 * Daily RSI divergence, the way it is drawn on a daily chart.
 *
 * Bullish: two RSI(14) swing lows 5–40 sessions apart, the first at 30 or
 * under, the second at least 3 points higher and still under 50, while the
 * price made a lower low around the second swing. Bearish is the mirror
 * (first swing at 70 or over, a lower RSI high on a higher price high).
 *
 * A swing is an RSI value below (above) the three sessions on each side, so
 * it is only known three sessions later: that is the day the divergence
 * fires. The price low (high) is the lowest low (highest high) within three
 * sessions of the RSI swing, using only bars up to the firing day.
 *
 * This is the exact rule the nightly backtest measures
 * (scripts/scout-candle-backtest.mjs), so what is shown and what is tested
 * are the same thing.
 */

import { filledBars, rsiSeries, type DailyBar } from "./tape.js";

export type DivergenceSide = "bullish" | "bearish";

type DivergenceSwing = {
  /** YYYY-MM-DD of the price low (bullish) or high (bearish) near the swing. */
  day: string;
  rsi: number;
  price: number;
};

type DivergenceFire = {
  side: DivergenceSide;
  /** Bar index the divergence became visible on (second swing + 3 sessions). */
  index: number;
  first: DivergenceSwing;
  second: DivergenceSwing;
};

export type DailyDivergenceRead = DivergenceFire & {
  firedDay: string;
  /** Sessions since it fired: 0 means the latest bar. */
  sessionsAgo: number;
};

const PIVOT = 3;
const MIN_GAP = 5;
const MAX_GAP = 40;
const OVERSOLD = 30;
const RSI_STEP = 3;
/** A name fires again only after this many sessions. */
const REFIRE = 20;
/** How long a fire stays on the list. */
const DIVERGENCE_FRESH_SESSIONS = 5;

function isPivot(rsi: Array<number | null>, i: number, side: DivergenceSide): boolean {
  const v = rsi[i];
  if (v == null) return false;
  for (let k = 1; k <= PIVOT; k++) {
    const a = rsi[i - k];
    const b = rsi[i + k];
    if (a == null || b == null) return false;
    if (side === "bullish" ? !(v < a && v <= b) : !(v > a && v >= b)) return false;
  }
  return true;
}

function priceSwing(bars: DailyBar[], i: number, side: DivergenceSide): { day: string; price: number } {
  let best = bars[i]!;
  for (let k = i - PIVOT; k <= i + PIVOT; k++) {
    const bar = bars[k]!;
    if (side === "bullish" ? bar[3] < best[3] : bar[2] > best[2]) best = bar;
  }
  return { day: best[0], price: side === "bullish" ? best[3] : best[2] };
}

/** Every divergence in the history, oldest first, at most one per 20 sessions per side. */
export function rsiDivergenceFires(raw: DailyBar[], side: DivergenceSide): DivergenceFire[] {
  // A day with no low or high must not read as a price of zero.
  const bars = filledBars(raw);
  const rsi = rsiSeries(
    bars.map((b) => b[4]),
    14,
  );
  const pivots: number[] = [];
  for (let i = PIVOT; i < bars.length - PIVOT; i++) {
    if (isPivot(rsi, i, side)) pivots.push(i);
  }
  const out: DivergenceFire[] = [];
  let last = -Infinity;
  for (let j = 1; j < pivots.length; j++) {
    const b = pivots[j]!;
    for (let k = j - 1; k >= 0; k--) {
      const a = pivots[k]!;
      if (b - a > MAX_GAP) break;
      if (b - a < MIN_GAP) continue;
      const ra = rsi[a]!;
      const rb = rsi[b]!;
      const pa = priceSwing(bars, a, side);
      const pb = priceSwing(bars, b, side);
      const fits =
        side === "bullish"
          ? ra <= OVERSOLD && rb >= ra + RSI_STEP && rb < 50 && pb.price < pa.price
          : ra >= 100 - OVERSOLD && rb <= ra - RSI_STEP && rb > 50 && pb.price > pa.price;
      if (!fits) continue;
      const index = b + PIVOT;
      if (index - last >= REFIRE) {
        out.push({
          side,
          index,
          first: { day: pa.day, rsi: ra, price: pa.price },
          second: { day: pb.day, rsi: rb, price: pb.price },
        });
        last = index;
      }
      break;
    }
  }
  return out;
}

/**
 * The newest divergence that fired in the last few sessions, or null.
 * When both sides fired, the newer one wins.
 */
export function dailyRsiDivergence(
  bars: DailyBar[],
  freshSessions = DIVERGENCE_FRESH_SESSIONS,
): DailyDivergenceRead | null {
  if (bars.length < 60) return null;
  // A year and a half of bars is plenty for RSI(14) to settle; it keeps the nightly scan quick.
  const window = bars.slice(-380);
  const lastIndex = window.length - 1;
  let best: DailyDivergenceRead | null = null;
  for (const side of ["bullish", "bearish"] as const) {
    const fires = rsiDivergenceFires(window, side);
    const fire = fires[fires.length - 1];
    if (!fire) continue;
    const sessionsAgo = lastIndex - fire.index;
    if (sessionsAgo > freshSessions) continue;
    if (!best || sessionsAgo < best.sessionsAgo) {
      best = { ...fire, firedDay: window[fire.index]![0], sessionsAgo };
    }
  }
  return best;
}

/**
 * Rank for the Technical lens: 0.06 to 0.10, larger for a bigger RSI step,
 * fading over the days it stays on the list. Bearish reads never rank.
 */
export function divergenceSignalScore(read: Pick<DailyDivergenceRead, "side" | "first" | "second" | "sessionsAgo">): number {
  if (read.side !== "bullish") return 0;
  const step = Math.max(0, read.second.rsi - read.first.rsi);
  const base = 0.06 + Math.min(0.04, step / 250);
  const fade = 1 - Math.min(read.sessionsAgo, DIVERGENCE_FRESH_SESSIONS) / (2 * DIVERGENCE_FRESH_SESSIONS);
  return Math.round(base * fade * 1000) / 1000;
}
