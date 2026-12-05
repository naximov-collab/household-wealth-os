/**
 * Daily tape maths — indicators and range stats over OHLCV closes.
 * Pure functions; no I/O. Bars are `[day, o, h, l, c, v]` oldest first.
 */

export type DailyBar = [string, number, number, number, number, number];

/**
 * Bars with every price present. Yahoo sometimes sends a close with no open,
 * high or low; the missing ones are taken from the open and close so a gap
 * never reads as a price of zero.
 */
export function filledBars(bars: readonly DailyBar[]): DailyBar[] {
  return bars.map((b) => {
    const c = b[4];
    const o = Number.isFinite(b[1]) && b[1] > 0 ? b[1] : c;
    const h = Number.isFinite(b[2]) && b[2] > 0 ? Math.max(b[2], o, c) : Math.max(o, c);
    const l = Number.isFinite(b[3]) && b[3] > 0 ? Math.min(b[3], o, c) : Math.min(o, c);
    const v = Number.isFinite(b[5]) && b[5] > 0 ? b[5] : 0;
    return [b[0], o, h, l, c, v];
  });
}

/** RSI from Wilder averages: 50 on a flat stretch, 100 with gains and no losses. */
function rsiFrom(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

export function closesOf(bars: DailyBar[]): number[] {
  return bars.map((b) => b[4]);
}

export function daysOf(bars: DailyBar[]): string[] {
  return bars.map((b) => b[0]);
}

/** Simple moving average of the last `period` closes; null until enough bars. */
export function sma(closes: number[], period: number): number | null {
  if (period <= 0 || closes.length < period) return null;
  let sum = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    sum += closes[i]!;
  }
  return sum / period;
}

/** Full SMA series (nulls until the window fills), aligned with `closes`. */
export function smaSeries(closes: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i]!;
    if (i >= period) sum -= closes[i - period]!;
    out.push(i + 1 >= period ? sum / period : null);
  }
  return out;
}

/**
 * Wilder RSI(period). Returns the latest value, or null until the window fills.
 */
export function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
  }
  return rsiFrom(avgGain, avgLoss);
}

/** Wilder average true range (14). */
export function atrSeries(raw: DailyBar[], period = 14): Array<number | null> {
  const bars = filledBars(raw);
  const out: Array<number | null> = Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const tr = bars.map((b, i) => {
    if (i === 0) return b[2] - b[3];
    const pc = bars[i - 1]![4];
    return Math.max(b[2] - b[3], Math.abs(b[2] - pc), Math.abs(b[3] - pc));
  });
  let atr = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = atr;
  for (let i = period + 1; i < bars.length; i++) {
    atr = (atr * (period - 1) + tr[i]!) / period;
    out[i] = atr;
  }
  return out;
}

/** The latest ATR(14) and what it is as a share of the close. */
export function atrNow(bars: DailyBar[]): { atr: number; pct: number } | null {
  const series = atrSeries(bars);
  const atr = series[series.length - 1];
  const close = bars[bars.length - 1]?.[4];
  if (atr == null || !(close != null && close > 0)) return null;
  return { atr, pct: (atr / close) * 100 };
}

export type Range52w = {
  high: number;
  low: number;
  /** 0 = at low, 1 = at high */
  position: number;
  /** Positive = % below the high (distance from high). */
  pctBelowHigh: number;
};

/** Last ~252 trading days (or whole series if shorter). */
export function range52w(bars: DailyBar[]): Range52w | null {
  if (bars.length === 0) return null;
  const window = filledBars(bars.slice(-252));
  let high = -Infinity;
  let low = Infinity;
  for (const b of window) {
    if (b[2] > high) high = b[2];
    if (b[3] < low) low = b[3];
  }
  if (!Number.isFinite(high) || !Number.isFinite(low) || high <= 0) return null;
  const last = window[window.length - 1]![4];
  const span = high - low;
  const position = span > 0 ? (last - low) / span : 1;
  const pctBelowHigh = high > 0 ? ((high - last) / high) * 100 : 0;
  return { high, low, position, pctBelowHigh };
}

export type TrendChip = {
  ma50: number | null;
  ma200: number | null;
  above50: boolean | null;
  above200: boolean | null;
};

export function trendVsMas(closes: number[]): TrendChip {
  const ma50 = sma(closes, 50);
  const ma200 = sma(closes, 200);
  const last = closes[closes.length - 1];
  return {
    ma50,
    ma200,
    above50: ma50 != null && last != null ? last >= ma50 : null,
    above200: ma200 != null && last != null ? last >= ma200 : null,
  };
}

export type TapeStats = {
  lastClose: number;
  lastDay: string;
  rsi14: number | null;
  range: Range52w | null;
  trend: TrendChip;
  change1m: number | null;
  change3m: number | null;
  change1y: number | null;
  /** ATR(14) as a share of the close: the typical daily move, in %. */
  atrPct?: number | null;
  /** ATR(14) in the share's own price units. */
  atr?: number | null;
};

function pctChangeSince(bars: DailyBar[], tradingDaysBack: number): number | null {
  if (bars.length < tradingDaysBack + 1) return null;
  const last = bars[bars.length - 1]![4];
  const prev = bars[bars.length - 1 - tradingDaysBack]![4];
  if (!(prev > 0)) return null;
  return ((last - prev) / prev) * 100;
}

export function tapeStats(bars: DailyBar[]): TapeStats | null {
  if (bars.length === 0) return null;
  const closes = closesOf(bars);
  const last = bars[bars.length - 1]!;
  const atr = atrNow(bars);
  return {
    lastClose: last[4],
    lastDay: last[0],
    rsi14: rsi(closes, 14),
    range: range52w(bars),
    trend: trendVsMas(closes),
    change1m: pctChangeSince(bars, 21),
    change3m: pctChangeSince(bars, 63),
    change1y: pctChangeSince(bars, 252),
    atrPct: atr?.pct ?? null,
    atr: atr?.atr ?? null,
  };
}

/** Bollinger bands on the latest close window. */
export function bollingerBands(
  closes: number[],
  period = 20,
  mult = 2,
): { upper: number; middle: number; lower: number } | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  const middle = slice.reduce((a, b) => a + b, 0) / period;
  const variance =
    slice.reduce((s, c) => s + (c - middle) ** 2, 0) / period;
  const sd = Math.sqrt(variance);
  return {
    upper: middle + mult * sd,
    middle,
    lower: middle - mult * sd,
  };
}

export type BollingerPoint = {
  upper: number;
  middle: number;
  lower: number;
};

/** Rolling Bollinger bands aligned with `closes`. */
export function bollingerSeries(
  closes: number[],
  period = 20,
  mult = 2,
): Array<BollingerPoint | null> {
  const out: Array<BollingerPoint | null> = [];
  for (let i = 0; i < closes.length; i++) {
    if (i + 1 < period) {
      out.push(null);
      continue;
    }
    const slice = closes.slice(i + 1 - period, i + 1);
    const middle = slice.reduce((a, b) => a + b, 0) / period;
    const variance =
      slice.reduce((s, c) => s + (c - middle) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    out.push({
      upper: middle + mult * sd,
      middle,
      lower: middle - mult * sd,
    });
  }
  return out;
}

/** Wilder RSI at each bar (null until the window fills). */
export function rsiSeries(
  closes: number[],
  period = 14,
): Array<number | null> {
  const out: Array<number | null> = Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiFrom(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = rsiFrom(avgGain, avgLoss);
  }
  return out;
}
