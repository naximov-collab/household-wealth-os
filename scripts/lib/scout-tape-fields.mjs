/**
 * Desktop port of engine `scoutFieldsFromBars` / RSI / 52w range.
 * Kept in lockstep by packages/engine/tests/scoutTapeFieldsScript.test.ts.
 */

/** @typedef {[string, number, number, number, number, number]} DailyBar */

function clamp01(x) {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

function closesOf(bars) {
  return bars.map((b) => b[4]);
}

/** Wilder RSI — same as packages/engine/src/tape.ts */
function rsi(closes, period = 14) {
  if (closes.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** Simple moving average of the last `period` closes; null until enough bars. */
function sma(closes, period) {
  if (period <= 0 || closes.length < period) return null;
  let sum = 0;
  for (let i = closes.length - period; i < closes.length; i++) sum += closes[i];
  return sum / period;
}

function trendVsMas(closes) {
  const ma50 = sma(closes, 50);
  const ma200 = sma(closes, 200);
  const last = closes[closes.length - 1];
  return {
    above50: ma50 != null && last != null ? last >= ma50 : null,
    above200: ma200 != null && last != null ? last >= ma200 : null,
  };
}

/** Last ~252 trading days — same as packages/engine/src/tape.ts */
function range52w(bars) {
  if (bars.length === 0) return null;
  const window = bars.slice(-252);
  let high = -Infinity;
  let low = Infinity;
  for (const b of window) {
    if (b[2] > high) high = b[2];
    if (b[3] < low) low = b[3];
  }
  if (!Number.isFinite(high) || !Number.isFinite(low) || high <= 0) return null;
  const last = window[window.length - 1][4];
  const span = high - low;
  const position = span > 0 ? (last - low) / span : 1;
  const pctBelowHigh = high > 0 ? ((high - last) / high) * 100 : 0;
  return { high, low, position, pctBelowHigh };
}

/**
 * Bars before a drawdown is published. Under a year it is the fall from the
 * high since listing (SpaceX listed in June); under ~5 months it stays unknown.
 * Same as packages/engine/src/scout.ts.
 */
const DRAWDOWN_MIN_BARS = 100;
/** Trading days back for a 6-month change (~126). */
const MOMENTUM_LOOKBACK = 126;
const PARTICIPATION_BARS = 21;
const VOLUME_WINDOW = 20;
const TOP_OF_RANGE = 0.75;
const RSI_STRETCHED = 65;
const VOLUME_TIMES = 2;
const TIGHT_RECENT = 10;
const TIGHT_PRIOR = 60;
const TIGHT_BARS = TIGHT_RECENT + TIGHT_PRIOR;
const TIGHT_MAX = 0.6;

function realPositive(n) {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  return n;
}

function filledDailyBars(bars) {
  return bars.map((b) => {
    const close = b[4];
    const open = realPositive(b[1]) ?? close;
    const high = realPositive(b[2]) ?? Math.max(open, close);
    const low = realPositive(b[3]) ?? Math.min(open, close);
    const vol = b[5] != null && Number.isFinite(b[5]) && b[5] >= 0 ? b[5] : 0;
    return [b[0], open, high, low, close, vol];
  });
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function sessionMatches(bars, sessionDay) {
  const day = typeof sessionDay === "string" ? sessionDay.trim() : "";
  if (!day) return false;
  return bars[bars.length - 1]?.[0] === day;
}

function participationFacts(bars, rsiValue) {
  if (bars.length < PARTICIPATION_BARS) return null;
  if (rsiValue == null || !Number.isFinite(rsiValue) || rsiValue >= RSI_STRETCHED) {
    return null;
  }
  const window = bars.slice(-PARTICIPATION_BARS);
  const signal = window[window.length - 1];
  const high = realPositive(signal[2]);
  const low = realPositive(signal[3]);
  const close = signal[4];
  const vol = realPositive(signal[5]);
  if (high == null || low == null || vol == null || !(close > 0)) return null;
  if (high < low) return null;
  const span = high - low;
  if (!(span > 0)) return null;
  const position = (close - low) / span;
  if (!Number.isFinite(position) || position < TOP_OF_RANGE || position > 1) {
    return null;
  }
  const volumes = [];
  for (const bar of window.slice(0, VOLUME_WINDOW)) {
    if (realPositive(bar[2]) == null || realPositive(bar[3]) == null) return null;
    const v = realPositive(bar[5]);
    if (v == null) return null;
    volumes.push(v);
  }
  const med = median(volumes);
  if (med == null || !(med > 0) || !Number.isFinite(med)) return null;
  const ratio = vol / med;
  if (!Number.isFinite(ratio) || ratio < VOLUME_TIMES) return null;
  return { rangePosition: position, volumeVsMedian: ratio };
}

function dailyRangeFrac(bar) {
  const high = realPositive(bar[2]);
  const low = realPositive(bar[3]);
  const close = bar[4];
  if (high == null || low == null || !(close > 0) || high < low) return null;
  const frac = (high - low) / close;
  return Number.isFinite(frac) ? frac : null;
}

function tightRangeFact(bars) {
  if (bars.length < TIGHT_BARS) return null;
  const window = bars.slice(-TIGHT_BARS);
  const fracs = [];
  for (const bar of window) {
    const frac = dailyRangeFrac(bar);
    if (frac == null) return null;
    fracs.push(frac);
  }
  const med = median(fracs.slice(0, TIGHT_PRIOR));
  if (med == null || !(med > 0) || !Number.isFinite(med)) return null;
  const recent = fracs.slice(TIGHT_PRIOR);
  const avg = recent.reduce((sum, n) => sum + n, 0) / recent.length;
  if (!Number.isFinite(avg)) return null;
  const ratio = avg / med;
  if (!Number.isFinite(ratio) || ratio > TIGHT_MAX) return null;
  return ratio;
}

export function participationContribution(volumeVsMedian, rangePosition) {
  const volExtra = Math.min(3, Math.max(0, volumeVsMedian - VOLUME_TIMES));
  const posExtra = Math.min(
    1,
    Math.max(0, (rangePosition - TOP_OF_RANGE) / (1 - TOP_OF_RANGE)),
  );
  return 1 + volExtra + posExtra;
}

export function tightRangeContribution(ratio) {
  const extra = Math.min(4, Math.max(0, ((TIGHT_MAX - ratio) / TIGHT_MAX) * 4));
  return 1 + extra;
}

export function roundTenth(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Bar-signal portion of the tape score, plus any extra real contributions.
 * Ignores a previously stored sum so filing facts cannot be added twice.
 * Returns null when nothing passed.
 * @param {Record<string, unknown>} row
 * @param {number} [extra]
 */
export function rebuildSignalScore(row, extra = 0) {
  let contribution = Number.isFinite(extra) && extra > 0 ? extra : 0;
  const rangePosition = Number(row?.rangePosition ?? row?.p);
  const volumeVsMedian = Number(row?.volumeVsMedian ?? row?.x);
  const tightRange = Number(row?.tightRange ?? row?.t);
  if (Number.isFinite(rangePosition) && Number.isFinite(volumeVsMedian)) {
    contribution += participationContribution(volumeVsMedian, rangePosition);
  }
  if (Number.isFinite(tightRange)) {
    contribution += tightRangeContribution(tightRange);
  }
  if (!(contribution > 0)) return null;
  return roundTenth(contribution);
}

/**
 * RSI / drawdown / momentum from daily bars.
 * Drawdown is a fraction below the ~52-week high; momentum is a 0–1 score
 * from ~6-month price change. Short series return unknown — never a mid-pack
 * 15% drawdown or 0.5 momentum.
 *
 * @param {DailyBar[]} bars
 * @param {string | null | undefined} [sessionDay]
 */
export function scoutFieldsFromBars(bars, sessionDay) {
  if (!Array.isArray(bars) || bars.length === 0) return null;
  const filled = filledDailyBars(bars);
  const closes = closesOf(filled);
  let drawdownFromHigh = null;
  if (filled.length >= DRAWDOWN_MIN_BARS) {
    const range = range52w(filled);
    if (range != null) drawdownFromHigh = clamp01(range.pctBelowHigh / 100);
  }
  let momentum = null;
  if (filled.length >= MOMENTUM_LOOKBACK + 1) {
    const last = filled[filled.length - 1][4];
    const prev = filled[filled.length - 1 - MOMENTUM_LOOKBACK][4];
    if (prev > 0) {
      momentum = clamp01(0.5 + (((last - prev) / prev) * 100) / 50);
    }
  }
  const trend = trendVsMas(closes);
  const lastBar = filled[filled.length - 1];
  const rsiValue = rsi(closes, 14);
  const out = {
    rsi: rsiValue,
    drawdownFromHigh,
    momentum,
    lastClose: closes.length > 0 ? closes[closes.length - 1] : null,
    lastDay: lastBar[0],
    above50: trend.above50,
    above200: trend.above200,
  };
  if (!sessionMatches(bars, sessionDay)) return out;
  const participation = participationFacts(bars, rsiValue);
  const tight = tightRangeFact(bars);
  let contribution = 0;
  if (participation) {
    out.rangePosition = participation.rangePosition;
    out.volumeVsMedian = participation.volumeVsMedian;
    contribution += participationContribution(
      participation.volumeVsMedian,
      participation.rangePosition,
    );
  }
  if (tight != null) {
    out.tightRange = tight;
    contribution += tightRangeContribution(tight);
  }
  if (contribution > 0) out.signalScore = roundTenth(contribution);
  return out;
}
