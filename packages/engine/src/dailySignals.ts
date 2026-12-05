/**
 * Daily-candle signals: the classic chart readings, each with a fixed,
 * testable definition. Every function sees only bars up to the day a signal
 * fires, so the nightly backtest (scripts/scout-candle-backtest.mjs) measures
 * exactly what the holding page shows.
 *
 * Bars are `[day, o, h, l, c, v]`, oldest first, finished sessions only.
 */

import { filledBars, rsiSeries, smaSeries, type DailyBar } from "./tape.js";

export type DailySignalSide = "up" | "down";

export type DailySignalId =
  | "macd-cross-up"
  | "macd-cross-down"
  | "macd-div-up"
  | "macd-div-down"
  | "golden-cross"
  | "death-cross"
  | "ma20-50-up"
  | "ma20-50-down"
  | "high-52w-volume"
  | "low-52w-volume"
  | "range-break-up"
  | "range-break-down"
  | "heavy-buying"
  | "heavy-selling"
  | "obv-div-up"
  | "obv-div-down"
  | "double-bottom"
  | "double-top"
  | "inverse-head-shoulders"
  | "head-shoulders"
  | "triangle-up"
  | "triangle-down"
  | "flag-up"
  | "flag-down"
  | "engulfing-up"
  | "engulfing-down"
  | "hammer"
  | "shooting-star"
  | "doji-support"
  | "doji-resistance"
  | "hidden-div-up"
  | "hidden-div-down"
  | "stochastic-up"
  | "stochastic-down";

type SignalCopy = { side: DailySignalSide; label: string; sentence: string };

export const DAILY_SIGNALS: Record<DailySignalId, SignalCopy> = {
  "macd-cross-up": { side: "up", label: "MACD crossed up", sentence: "Daily MACD crossed above its signal line." },
  "macd-cross-down": { side: "down", label: "MACD crossed down", sentence: "Daily MACD crossed below its signal line." },
  "macd-div-up": { side: "up", label: "MACD divergence up", sentence: "Price made a lower low while daily MACD made a higher low." },
  "macd-div-down": { side: "down", label: "MACD divergence down", sentence: "Price made a higher high while daily MACD made a lower high." },
  "golden-cross": { side: "up", label: "Golden cross", sentence: "The 50-day average crossed above the 200-day average." },
  "death-cross": { side: "down", label: "Death cross", sentence: "The 50-day average crossed below the 200-day average." },
  "ma20-50-up": { side: "up", label: "20-day over 50-day", sentence: "The 20-day average crossed above the 50-day average." },
  "ma20-50-down": { side: "down", label: "20-day under 50-day", sentence: "The 20-day average crossed below the 50-day average." },
  "high-52w-volume": { side: "up", label: "New 52-week high on volume", sentence: "Closed at a new 52-week high on at least 1.5 times normal volume." },
  "low-52w-volume": { side: "down", label: "New 52-week low on volume", sentence: "Closed at a new 52-week low on at least 1.5 times normal volume." },
  "range-break-up": { side: "up", label: "Broke resistance", sentence: "Closed above a three-month trading range on at least 1.5 times normal volume." },
  "range-break-down": { side: "down", label: "Broke support", sentence: "Closed below a three-month trading range on at least 1.5 times normal volume." },
  "heavy-buying": { side: "up", label: "Heavy buying", sentence: "Rose at least 3% on at least twice normal volume." },
  "heavy-selling": { side: "down", label: "Heavy selling", sentence: "Fell at least 3% on at least twice normal volume." },
  "obv-div-up": { side: "up", label: "Volume divergence up", sentence: "Price made a lower low while on-balance volume made a higher low." },
  "obv-div-down": { side: "down", label: "Volume divergence down", sentence: "Price made a higher high while on-balance volume made a lower high." },
  "double-bottom": { side: "up", label: "Double bottom", sentence: "Two lows at about the same price, then a close above the peak between them." },
  "double-top": { side: "down", label: "Double top", sentence: "Two highs at about the same price, then a close below the dip between them." },
  "inverse-head-shoulders": { side: "up", label: "Inverse head and shoulders", sentence: "Three lows with the middle one deepest, then a close above the neckline." },
  "head-shoulders": { side: "down", label: "Head and shoulders", sentence: "Three highs with the middle one highest, then a close below the neckline." },
  "triangle-up": { side: "up", label: "Triangle break up", sentence: "A narrowing six-week range, then a close above its top." },
  "triangle-down": { side: "down", label: "Triangle break down", sentence: "A narrowing six-week range, then a close below its bottom." },
  "flag-up": { side: "up", label: "Bull flag", sentence: "A sharp two-week rise, a tight pause, then a close above the pause." },
  "flag-down": { side: "down", label: "Bear flag", sentence: "A sharp two-week fall, a tight pause, then a close below the pause." },
  "engulfing-up": { side: "up", label: "Bullish engulfing", sentence: "After a fall, an up day whose body covers the previous down day." },
  "engulfing-down": { side: "down", label: "Bearish engulfing", sentence: "After a rise, a down day whose body covers the previous up day." },
  hammer: { side: "up", label: "Hammer", sentence: "After a fall, a day with a long lower wick and a small body near the top." },
  "shooting-star": { side: "down", label: "Shooting star", sentence: "After a rise, a day with a long upper wick and a small body near the bottom." },
  "doji-support": { side: "up", label: "Doji at support", sentence: "An open-equals-close day at the three-month low." },
  "doji-resistance": { side: "down", label: "Doji at resistance", sentence: "An open-equals-close day at the three-month high." },
  "hidden-div-up": { side: "up", label: "Hidden divergence up", sentence: "In an uptrend, price made a higher low while daily RSI made a lower low." },
  "hidden-div-down": { side: "down", label: "Hidden divergence down", sentence: "In a downtrend, price made a lower high while daily RSI made a higher high." },
  "stochastic-up": { side: "up", label: "Stochastic turned up", sentence: "Stochastic %K crossed above %D below 20." },
  "stochastic-down": { side: "down", label: "Stochastic turned down", sentence: "Stochastic %K crossed below %D above 80." },
};



type DailySignalFire = { id: DailySignalId; index: number };

type Series = Array<number | null>;

/** Exponential average seeded with the simple average of the first `period` values. */
function emaSeries(values: Series, period: number): Series {
  const out: Series = Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let seed: number[] = [];
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null) continue;
    if (prev == null) {
      seed.push(v);
      if (seed.length === period) {
        prev = seed.reduce((a, b) => a + b, 0) / period;
        out[i] = prev;
        seed = [];
      }
      continue;
    }
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** MACD(12, 26, 9): the line and its signal. */
function macdSeries(closes: number[]): { macd: Series; signal: Series } {
  const fast = emaSeries(closes, 12);
  const slow = emaSeries(closes, 26);
  const macd: Series = closes.map((_, i) => (fast[i] != null && slow[i] != null ? fast[i]! - slow[i]! : null));
  return { macd, signal: emaSeries(macd, 9) };
}

function smaOf(values: Series, period: number): Series {
  const out: Series = Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j];
      if (v == null) {
        ok = false;
        break;
      }
      sum += v;
    }
    if (ok) out[i] = sum / period;
  }
  return out;
}

/** Full stochastic (14, 3, 3): %K smoothed over 3, %D its 3-day average. */
function stochasticSeries(bars: DailyBar[]): { k: Series; d: Series } {
  const raw: Series = bars.map((b, i) => {
    if (i < 13) return null;
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - 13; j <= i; j++) {
      hh = Math.max(hh, bars[j]![2]);
      ll = Math.min(ll, bars[j]![3]);
    }
    return hh > ll ? ((b[4] - ll) / (hh - ll)) * 100 : 50;
  });
  const k = smaOf(raw, 3);
  return { k, d: smaOf(k, 3) };
}

function obvSeries(bars: DailyBar[]): number[] {
  const out: number[] = [];
  let obv = 0;
  for (let i = 0; i < bars.length; i++) {
    if (i > 0) {
      const d = bars[i]![4] - bars[i - 1]![4];
      if (d > 0) obv += bars[i]![5];
      else if (d < 0) obv -= bars[i]![5];
    }
    out.push(obv);
  }
  return out;
}

/** Average volume over the 50 sessions before `i`; null when volume is missing. */
function priorVolume(bars: DailyBar[], i: number): number | null {
  if (i < 50) return null;
  let sum = 0;
  let n = 0;
  for (let j = i - 50; j < i; j++) {
    const v = bars[j]![5];
    if (v > 0) {
      sum += v;
      n += 1;
    }
  }
  return n >= 40 ? sum / n : null;
}

function maxHigh(bars: DailyBar[], from: number, to: number): number {
  let hi = -Infinity;
  for (let j = Math.max(0, from); j <= to; j++) hi = Math.max(hi, bars[j]![2]);
  return hi;
}

function minLow(bars: DailyBar[], from: number, to: number): number {
  let lo = Infinity;
  for (let j = Math.max(0, from); j <= to; j++) lo = Math.min(lo, bars[j]![3]);
  return lo;
}

const PIVOT = 3;

/** Swing lows (or highs) of a series, each known `k` sessions after it. */
function pivots(series: Series, side: "low" | "high", k: number): number[] {
  const out: number[] = [];
  for (let i = k; i < series.length - k; i++) {
    const v = series[i];
    if (v == null) continue;
    let ok = true;
    for (let j = 1; j <= k && ok; j++) {
      const a = series[i - j];
      const b = series[i + j];
      if (a == null || b == null) ok = false;
      else if (side === "low" ? !(v < a && v <= b) : !(v > a && v >= b)) ok = false;
    }
    if (ok) out.push(i);
  }
  return out;
}

type DivergenceKind = "regular" | "hidden";

/**
 * Price against an oscillator at two swings 5–60 sessions apart, known three
 * sessions after the second. Regular up: lower price low, higher oscillator
 * low. Hidden up: higher price low, lower oscillator low. Down mirrors both.
 */
function divergenceFires(
  bars: DailyBar[],
  osc: Series,
  side: DailySignalSide,
  kind: DivergenceKind,
  accept: (a: number, b: number) => boolean = () => true,
): number[] {
  const swing = pivots(osc, side === "up" ? "low" : "high", PIVOT);
  const priceAt = (i: number) =>
    side === "up" ? minLow(bars, i - PIVOT, i + PIVOT) : maxHigh(bars, i - PIVOT, i + PIVOT);
  const out: number[] = [];
  for (let j = 1; j < swing.length; j++) {
    const b = swing[j]!;
    for (let m = j - 1; m >= 0; m--) {
      const a = swing[m]!;
      if (b - a > 60) break;
      if (b - a < 5) continue;
      const oa = osc[a]!;
      const ob = osc[b]!;
      const pa = priceAt(a);
      const pb = priceAt(b);
      const lowerPrice = side === "up" ? pb < pa : pb > pa;
      const higherOsc = side === "up" ? ob > oa : ob < oa;
      const fits = kind === "regular" ? lowerPrice && higherOsc : !lowerPrice && pb !== pa && !higherOsc && ob !== oa;
      if (fits && accept(a, b)) out.push(b + PIVOT);
      break;
    }
  }
  return out;
}

function crosses(a: Series, b: Series, i: number, up: boolean): boolean {
  const a0 = a[i - 1];
  const b0 = b[i - 1];
  const a1 = a[i];
  const b1 = b[i];
  if (a0 == null || b0 == null || a1 == null || b1 == null) return false;
  return up ? a0 <= b0 && a1 > b1 : a0 >= b0 && a1 < b1;
}

/** Least-squares slope of a series, per session. */
function slope(values: number[]): number {
  const n = values.length;
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (values[i]! - my);
    den += (i - mx) ** 2;
  }
  return den > 0 ? num / den : 0;
}

/** A signal fires again only after this many sessions. */
const REFIRE = 10;

/** Every daily signal in the history, oldest first. */
export function dailySignalFires(raw: DailyBar[]): DailySignalFire[] {
  const bars = filledBars(raw);
  const n = bars.length;
  if (n < 60) return [];
  const closes = bars.map((b) => b[4]);
  const sma20 = smaSeries(closes, 20);
  const sma50 = smaSeries(closes, 50);
  const sma200 = smaSeries(closes, 200);
  const { macd, signal } = macdSeries(closes);
  const { k, d } = stochasticSeries(bars);
  const rsi = rsiSeries(closes, 14);
  const obv = obvSeries(bars);
  const hasVolume = bars.slice(-60).filter((b) => b[5] > 0).length >= 40;

  const hits: DailySignalFire[] = [];
  const add = (id: DailySignalId, index: number) => {
    if (index >= 0 && index < n) hits.push({ id, index });
  };

  // Divergences, known three sessions after the second swing.
  for (const i of divergenceFires(bars, macd, "up", "regular", (a) => (macd[a] ?? 0) < 0)) add("macd-div-up", i);
  for (const i of divergenceFires(bars, macd, "down", "regular", (a) => (macd[a] ?? 0) > 0)) add("macd-div-down", i);
  if (hasVolume) {
    for (const i of divergenceFires(bars, obv, "up", "regular")) add("obv-div-up", i);
    for (const i of divergenceFires(bars, obv, "down", "regular")) add("obv-div-down", i);
  }
  const trend = (i: number, up: boolean) => sma200[i] != null && (up ? closes[i]! > sma200[i]! : closes[i]! < sma200[i]!);
  for (const i of divergenceFires(bars, rsi, "up", "hidden")) if (trend(i, true)) add("hidden-div-up", i);
  for (const i of divergenceFires(bars, rsi, "down", "hidden")) if (trend(i, false)) add("hidden-div-down", i);

  // Price swings for the formations: five sessions each side.
  const F = 5;
  const lows = pivots(bars.map((b) => b[3]), "low", F);
  const highs = pivots(bars.map((b) => b[2]), "high", F);

  /** First close past `line` within 30 sessions of `from`, using no later bars. */
  const breakAfter = (from: number, line: number, up: boolean): number | null => {
    for (let i = from; i < Math.min(n, from + 30); i++) {
      if (up ? closes[i]! > line : closes[i]! < line) return i;
    }
    return null;
  };

  // Double bottom and top.
  for (let j = 1; j < lows.length; j++) {
    const a = lows[j - 1]!;
    const b = lows[j]!;
    if (b - a < 10 || b - a > 60) continue;
    const la = bars[a]![3];
    const lb = bars[b]![3];
    if (Math.abs(lb - la) / la > 0.03) continue;
    const neck = maxHigh(bars, a + 1, b - 1);
    if (neck < Math.max(la, lb) * 1.05) continue;
    const hit = breakAfter(b + F, neck, true);
    if (hit != null) add("double-bottom", hit);
  }
  for (let j = 1; j < highs.length; j++) {
    const a = highs[j - 1]!;
    const b = highs[j]!;
    if (b - a < 10 || b - a > 60) continue;
    const ha = bars[a]![2];
    const hb = bars[b]![2];
    if (Math.abs(hb - ha) / ha > 0.03) continue;
    const neck = minLow(bars, a + 1, b - 1);
    if (neck > Math.min(ha, hb) * 0.95) continue;
    const hit = breakAfter(b + F, neck, false);
    if (hit != null) add("double-top", hit);
  }

  // Head and shoulders, and the inverse.
  for (let j = 2; j < highs.length; j++) {
    const [l, h, r] = [highs[j - 2]!, highs[j - 1]!, highs[j]!];
    if (h - l < 5 || h - l > 40 || r - h < 5 || r - h > 40) continue;
    const [pl, ph, pr] = [bars[l]![2], bars[h]![2], bars[r]![2]];
    if (!(ph > pl * 1.03 && ph > pr * 1.03) || Math.abs(pl - pr) / Math.max(pl, pr) > 0.05) continue;
    const neck = Math.min(minLow(bars, l + 1, h - 1), minLow(bars, h + 1, r - 1));
    const hit = breakAfter(r + F, neck, false);
    if (hit != null) add("head-shoulders", hit);
  }
  for (let j = 2; j < lows.length; j++) {
    const [l, h, r] = [lows[j - 2]!, lows[j - 1]!, lows[j]!];
    if (h - l < 5 || h - l > 40 || r - h < 5 || r - h > 40) continue;
    const [pl, ph, pr] = [bars[l]![3], bars[h]![3], bars[r]![3]];
    if (!(ph < pl * 0.97 && ph < pr * 0.97) || Math.abs(pl - pr) / Math.max(pl, pr) > 0.05) continue;
    const neck = Math.max(maxHigh(bars, l + 1, h - 1), maxHigh(bars, h + 1, r - 1));
    const hit = breakAfter(r + F, neck, true);
    if (hit != null) add("inverse-head-shoulders", hit);
  }

  for (let i = 1; i < n; i++) {
    const [, o, h, l, c, v] = bars[i]!;
    const prev = bars[i - 1]!;
    const range = h - l;
    const body = Math.abs(c - o);

    if (crosses(macd, signal, i, true)) add("macd-cross-up", i);
    if (crosses(macd, signal, i, false)) add("macd-cross-down", i);
    if (crosses(sma50, sma200, i, true)) add("golden-cross", i);
    if (crosses(sma50, sma200, i, false)) add("death-cross", i);
    if (crosses(sma20, sma50, i, true)) add("ma20-50-up", i);
    if (crosses(sma20, sma50, i, false)) add("ma20-50-down", i);
    if (crosses(k, d, i, true) && (k[i - 1] ?? 100) < 20 && (d[i - 1] ?? 100) < 20) add("stochastic-up", i);
    if (crosses(k, d, i, false) && (k[i - 1] ?? 0) > 80 && (d[i - 1] ?? 0) > 80) add("stochastic-down", i);

    // Volume-confirmed moves.
    const avgVol = hasVolume ? priorVolume(bars, i) : null;
    const volRatio = avgVol != null && avgVol > 0 ? v / avgVol : null;
    if (i >= 120 && volRatio != null && volRatio >= 1.5) {
      const back = Math.min(252, i);
      if (c > maxHigh(bars, i - back, i - 1)) add("high-52w-volume", i);
      if (c < minLow(bars, i - back, i - 1)) add("low-52w-volume", i);
      const top = maxHigh(bars, i - 60, i - 1);
      const bottom = minLow(bars, i - 60, i - 1);
      // A range, not a trend: the three months stayed within 25% of their middle.
      if (bottom > 0 && (top - bottom) / ((top + bottom) / 2) <= 0.25) {
        if (c > top) add("range-break-up", i);
        if (c < bottom) add("range-break-down", i);
      }
    }
    const dayMove = prev[4] > 0 ? c / prev[4] - 1 : 0;
    if (volRatio != null && volRatio >= 2) {
      if (dayMove >= 0.03) add("heavy-buying", i);
      if (dayMove <= -0.03) add("heavy-selling", i);
    }

    // Triangle: six weeks of narrowing range, then a close outside it.
    if (i >= 31) {
      const win = bars.slice(i - 30, i);
      const hs = win.map((b) => b[2]);
      const ls = win.map((b) => b[3]);
      const first = Math.max(...hs.slice(0, 10)) - Math.min(...ls.slice(0, 10));
      const last = Math.max(...hs.slice(-10)) - Math.min(...ls.slice(-10));
      const mid = (Math.max(...hs) + Math.min(...ls)) / 2;
      const narrowing = first > 0 && last < first * 0.6 && slope(hs) <= 0.0005 * mid && slope(ls) >= -0.0005 * mid && (slope(hs) < 0 || slope(ls) > 0);
      if (narrowing) {
        if (c > Math.max(...hs)) add("triangle-up", i);
        if (c < Math.min(...ls)) add("triangle-down", i);
      }
    }

    // Flags: a 15% move over ten sessions, a tight seven-session pause, then a break.
    if (i >= 18) {
      const flagFrom = i - 7;
      const poleFrom = flagFrom - 10;
      const p0 = bars[poleFrom]![4];
      const p1 = bars[flagFrom - 1]![4];
      const poleRange = maxHigh(bars, poleFrom, flagFrom - 1) - minLow(bars, poleFrom, flagFrom - 1);
      const fHigh = maxHigh(bars, flagFrom, i - 1);
      const fLow = minLow(bars, flagFrom, i - 1);
      const tight = poleRange > 0 && fHigh - fLow <= poleRange * 0.5;
      if (tight && p0 > 0 && p1 / p0 - 1 >= 0.15 && fLow >= p0 + (p1 - p0) * 0.5 && c > fHigh) add("flag-up", i);
      if (tight && p0 > 0 && p1 / p0 - 1 <= -0.15 && fHigh <= p0 - (p0 - p1) * 0.5 && c < fLow) add("flag-down", i);
    }

    // Candles. "After a fall" means the close before is under the close five sessions earlier.
    if (i >= 6 && range > 0) {
      const fell = prev[4] < bars[i - 6]![4];
      const rose = prev[4] > bars[i - 6]![4];
      const prevBody = Math.abs(prev[4] - prev[1]);
      if (fell && prev[4] < prev[1] && c > o && o <= prev[4] && c >= prev[1] && body > prevBody) add("engulfing-up", i);
      if (rose && prev[4] > prev[1] && c < o && o >= prev[4] && c <= prev[1] && body > prevBody) add("engulfing-down", i);
      const lowerWick = Math.min(o, c) - l;
      const upperWick = h - Math.max(o, c);
      if (fell && body <= range * 0.35 && lowerWick >= 2 * body && upperWick <= range * 0.15) add("hammer", i);
      if (rose && body <= range * 0.35 && upperWick >= 2 * body && lowerWick <= range * 0.15) add("shooting-star", i);
      if (i >= 61 && body <= range * 0.1) {
        if (l <= minLow(bars, i - 60, i - 1) * 1.02) add("doji-support", i);
        if (h >= maxHigh(bars, i - 60, i - 1) * 0.98) add("doji-resistance", i);
      }
    }
  }

  // Oldest first, and one fire per signal per ten sessions.
  hits.sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));
  const lastAt = new Map<DailySignalId, number>();
  const out: DailySignalFire[] = [];
  for (const hit of hits) {
    const prior = lastAt.get(hit.id);
    if (prior != null && hit.index - prior < REFIRE) continue;
    lastAt.set(hit.id, hit.index);
    out.push(hit);
  }
  return out;
}

export type DailySignalRead = SignalCopy & {
  id: DailySignalId;
  firedDay: string;
  /** Sessions since it fired: 0 means the latest bar. */
  sessionsAgo: number;
};

/** How long a fire stays on the holding page and This week. */
const FRESH_SESSIONS = 3;

/** Signals that fired in the last few sessions, newest first, one per signal. */
export function dailySignalsNow(bars: DailyBar[], freshSessions = FRESH_SESSIONS): DailySignalRead[] {
  // Two years is enough for the 200-day average and the 52-week high.
  const window = bars.slice(-520);
  const last = window.length - 1;
  const seen = new Set<DailySignalId>();
  const out: DailySignalRead[] = [];
  for (const fire of dailySignalFires(window).reverse()) {
    const ago = last - fire.index;
    if (ago > freshSessions) break;
    if (seen.has(fire.id)) continue;
    seen.add(fire.id);
    out.push({ id: fire.id, ...DAILY_SIGNALS[fire.id], firedDay: window[fire.index]![0], sessionsAgo: ago });
  }
  return out;
}
