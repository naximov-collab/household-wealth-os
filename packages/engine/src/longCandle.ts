/**
 * Long-term candlestick read. Daily bars are folded into weekly candles
 * so a one-day bounce or a 14-day RSI cannot call a peak.
 * The result is a chart stance. It does not place an order.
 */

import { filledBars, rsi, rsiSeries, sma } from "./tape.js";
import type { DailyBar } from "./tape.js";

export type LongCandleStance = "hold" | "stretched" | "broken";

/** Which weekly branch fired. The desktop scan stores this, not the sentence. */
export type LongCandleSignal = "divergence" | "flag" | "bearish";

export type LongCandleKind =
  | "broken"
  | "stretched"
  | "distribution"
  | "divergence"
  | "flag"
  | "turned"
  | "rebound"
  | "above"
  | "bounce"
  | "quiet";

export type LongCandleRead = {
  stance: LongCandleStance;
  kind: LongCandleKind;
  /** Extra weekly patterns that agreed with the kind. */
  signals: LongCandleSignal[];
  /** Rank weight. Higher means a cleaner match. */
  signalScore: number;
  /** Short label for the toggle view. */
  label: string;
  sentence: string;
  weeks: number;
  weeklyRsi: number | null;
  above40w: boolean | null;
  /** Fraction, e.g. 0.08 for +8% over eight weeks. */
  eightWeekReturn: number | null;
  /** Fraction below the three-year weekly high. 0 means at the high. */
  belowHigh3y: number | null;
  /**
   * Under 40 weeks since listing: an early read. The label and sentence say
   * so, the "average" is the average since listing, and the high is the high
   * since listing.
   */
  shortHistory: boolean;
};

const COPY: Record<LongCandleKind, { label: string; sentence: string }> = {
  broken: {
    label: "Trend broken",
    sentence:
      "The weekly uptrend is broken: lower highs, and the price is under a falling 40-week average. That is a weak chart. It is not an instruction to sell.",
  },
  stretched: {
    label: "Stretched",
    sentence:
      "Weekly candles are hot and close to the multi-year high. That is stretched, not a completed peak, so the chart does not say to sell.",
  },
  turned: {
    label: "Hold",
    sentence:
      "Hold. Weekly candles are turning up off a low, and the price is not at a multi-year peak.",
  },
  rebound: {
    label: "Hold",
    sentence:
      "Hold. Weekly momentum is hot because the price is rebounding, and it is still well under the multi-year high. That is not a peak.",
  },
  above: {
    label: "Hold",
    sentence:
      "Hold. Price is above a 40-week average that is not falling, and weekly momentum is not stretched.",
  },
  bounce: {
    label: "Hold",
    sentence:
      "Hold. The latest weekly candles have turned up. The 40-week average has not confirmed a new uptrend yet, and this is not a peak.",
  },
  quiet: {
    label: "Hold",
    sentence:
      "Hold. The weekly candles do not show a peak, and they do not show a fresh break of the long trend.",
  },
  divergence: {
    label: "Divergence",
    sentence:
      "Hold. Price has made a lower low more than once, and weekly RSI has made a higher low. That is strength under the surface.",
  },
  flag: {
    label: "Flag",
    sentence:
      "Hold. A rise has paused in a tight flag, and the price is pressing the top of that range.",
  },
  distribution: {
    label: "Exit",
    sentence:
      "Price is higher, and weekly RSI has made a lower high more than once. That is weakness under the surface. It is not an instruction to sell.",
  },
};

export function candleCopy(kind: LongCandleKind): { label: string; sentence: string } {
  return COPY[kind];
}

/** What an early read suggests, in the same three moves the full read uses. */
type EarlyCandleAction = "add" | "wait" | "hold";

function pctText(fraction: number): string {
  return `${Math.round(Math.abs(fraction) * 100)}%`;
}

/**
 * A recent listing's read from the weeks there are, with the caveat built in.
 * Some information beats none: it names the chart's stance (improving, still
 * falling, running hot, or steady) and says plainly that it rests on little
 * history and has not been tested.
 */
export function earlyCandleCopy(read: {
  kind: LongCandleKind;
  weeks: number;
  above40w: boolean | null;
  eightWeekReturn: number | null;
  belowHigh3y: number | null;
}): { action: EarlyCandleAction; label: string; sentence: string } {
  const caveat =
    `Early read on ${read.weeks} weeks since listing: too little history to test this ` +
    "signal, and no full year of results yet to value the company.";
  const r8 = read.eightWeekReturn;
  const under = read.belowHigh3y;
  const facts: string[] = [];
  if (under != null && under > 0.01) facts.push(`${pctText(under)} under its high since listing`);
  if (r8 != null) facts.push(`${r8 < 0 ? "down" : "up"} ${pctText(r8)} over 8 weeks`);
  if (read.above40w != null) {
    facts.push(read.above40w ? "above its average since listing" : "below its average since listing");
  }
  const factLine = facts.length > 0 ? ` It is ${facts.join(", ")}.` : "";
  const improving =
    read.kind === "turned" ||
    read.kind === "rebound" ||
    read.kind === "bounce" ||
    read.kind === "flag" ||
    read.kind === "divergence";
  if (read.kind === "stretched") {
    return {
      action: "wait",
      label: "Early read: wait to add",
      sentence: `Running hot near its high since listing.${factLine} ${caveat}`,
    };
  }
  if (improving) {
    return {
      action: "add",
      label: "Early read: room to add",
      sentence: `Turning up off its low since listing.${factLine} ${caveat}`,
    };
  }
  if (read.above40w === false && r8 != null && r8 < 0) {
    return {
      action: "wait",
      label: "Early read: hold, wait to add",
      sentence:
        `Still falling, with no sign of a turn yet.${factLine} The chart gives no reason to add yet, ` +
        `and on its own no reason to sell. ${caveat}`,
    };
  }
  return {
    action: "hold",
    label: "Early read: hold",
    sentence: `Steady, with no peak and no fresh fall.${factLine} ${caveat}`,
  };
}

/**
 * One long-term read from daily OHLCV, oldest first (see rawLongCandleRead).
 * A recent listing gets an early read: the stance in plain words, with the
 * caveat that it rests on little, untested history.
 */
export function longCandleRead(bars: DailyBar[]): LongCandleRead | null {
  const read = rawLongCandleRead(bars);
  if (!read) return null;
  if (read.weeks >= FULL_WEEKS) return { ...read, shortHistory: false };
  const early = earlyCandleCopy(read);
  return { ...read, label: early.label, sentence: early.sentence, shortHistory: true };
}

function stanceOf(kind: LongCandleKind): LongCandleStance {
  if (kind === "broken") return "broken";
  if (kind === "stretched" || kind === "distribution") return "stretched";
  return "hold";
}

/**
 * The reverse of the exit. Price prints a lower low while weekly RSI prints
 * a higher low, and that has happened at least twice in a row.
 * One higher RSI low is not enough. RSI at each swing is still low.
 */
function repeatedBullishDivergence(
  weeks: Week[],
  closes: number[],
  rsiLine: Array<number | null>,
): { streak: number; rise: number } | null {
  const n = closes.length;
  if (n < 40) return null;
  const start = Math.max(16, n - 40);
  const raw: { i: number; rsi: number; price: number }[] = [];
  for (let i = start + 2; i < n - 1; i++) {
    const value = rsiLine[i];
    if (value == null || value > 40) continue;
    const around = [i - 2, i - 1, i + 1, i + 2].map((j) => rsiLine[j]);
    // Strictly under the neighbouring weeks, so a flat RSI reading of 0 is not a swing.
    if (around.some((point) => point == null || value >= point)) continue;
    raw.push({ i, rsi: value, price: weeks[i]!.l });
  }
  const swings: { i: number; rsi: number; price: number }[] = [];
  for (const trough of raw) {
    const prev = swings[swings.length - 1];
    if (prev && trough.i - prev.i < 4) {
      if (trough.rsi < prev.rsi) swings[swings.length - 1] = trough;
      continue;
    }
    swings.push(trough);
  }
  let streak = 0;
  let rise = 0;
  for (let k = 1; k < swings.length; k++) {
    const prev = swings[k - 1]!;
    const cur = swings[k]!;
    if (cur.price < prev.price && cur.rsi - prev.rsi >= 2) {
      streak += 1;
      rise = cur.rsi - prev.rsi;
    } else streak = 0;
  }
  const last = swings[swings.length - 1];
  const rsiNow = rsiLine[n - 1];
  if (!last || streak < 2 || rsiNow == null || rsiNow >= 48) return null;
  if (n - 1 - last.i > 8) return null;
  const recentLow = minOf(weeks.slice(-8).map((w) => w.l));
  if (!(recentLow > 0 && closes[n - 1]! <= recentLow * 1.06)) return null;
  return { streak, rise: rise / 100 };
}

/**
 * A sharp weekly rise, then a short tight pause that is leaning into the top of the pause.
 * The pause has to be narrower than the rise, and it must not have given the rise back.
 */
function formingBreakoutFlag(weeks: Week[]): { tightness: number } | null {
  const flagLen = 5;
  const poleLen = 6;
  if (weeks.length < flagLen + poleLen + 12) return null;
  const flag = weeks.slice(-flagLen);
  const pole = weeks.slice(-flagLen - poleLen, -flagLen);
  const poleStart = pole[0]?.c ?? 0;
  const poleEnd = pole[pole.length - 1]?.c ?? 0;
  if (!(poleStart > 0 && poleEnd / poleStart - 1 >= 0.12)) return null;
  const poleHigh = maxOf(pole.map((w) => w.h));
  const poleLow = minOf(pole.map((w) => w.l));
  const poleRange = poleHigh - poleLow;
  if (poleRange <= 0) return null;
  const flagHigh = maxOf(flag.map((w) => w.h));
  const flagLow = minOf(flag.map((w) => w.l));
  const flagRange = flagHigh - flagLow;
  if (flagRange > poleRange * 0.55) return null;
  if (flagLow < (pole[0]?.l ?? flagLow)) return null;
  const flagOpen = flag[0]?.c ?? 0;
  const flagClose = flag[flag.length - 1]?.c ?? 0;
  if (!(flagOpen > 0 && flagClose / flagOpen - 1 <= 0.04)) return null;
  const priorHigh = maxOf(flag.slice(0, -1).map((w) => w.h));
  const pressing = priorHigh > 0 && flagClose >= priorHigh * 0.985;
  const upper = flagRange === 0 || (flagClose - flagLow) / flagRange >= 0.55;
  if (!pressing && !upper) return null;
  const tightness = Math.max(0, Math.min(1, 1 - flagRange / poleRange));
  return { tightness };
}

/**
 * The reverse of a low, rising RSI. Price keeps printing a higher high while
 * weekly RSI prints a lower high, and that has happened at least twice in a row.
 * One lower high is not enough.
 */
function repeatedBearishDivergence(
  weeks: Week[],
  closes: number[],
  rsiLine: Array<number | null>,
): { streak: number; fall: number } | null {
  const n = closes.length;
  if (n < 40) return null;
  const start = Math.max(16, n - 40);
  const raw: { i: number; rsi: number; price: number }[] = [];
  for (let i = start + 2; i < n - 1; i++) {
    const value = rsiLine[i];
    if (value == null || value < 60) continue;
    const around = [i - 2, i - 1, i + 1, i + 2].map((j) => rsiLine[j]);
    if (around.some((point) => point == null || value < point)) continue;
    raw.push({ i, rsi: value, price: weeks[i]!.h });
  }
  const swings: { i: number; rsi: number; price: number }[] = [];
  for (const peak of raw) {
    const prev = swings[swings.length - 1];
    if (prev && peak.i - prev.i < 4) {
      if (peak.rsi > prev.rsi) swings[swings.length - 1] = peak;
      continue;
    }
    swings.push(peak);
  }
  let streak = 0;
  let fall = 0;
  for (let k = 1; k < swings.length; k++) {
    const prev = swings[k - 1]!;
    const cur = swings[k]!;
    if (cur.price > prev.price && prev.rsi - cur.rsi >= 2) {
      streak += 1;
      fall = prev.rsi - cur.rsi;
    } else streak = 0;
  }
  const last = swings[swings.length - 1];
  const rsiNow = rsiLine[n - 1];
  if (!last || streak < 2 || rsiNow == null || rsiNow < 52) return null;
  if (n - 1 - last.i > 8) return null;
  const recentHigh = maxOf(weeks.slice(-8).map((w) => w.h));
  if (!(recentHigh > 0 && closes[n - 1]! >= recentHigh * 0.94)) return null;
  return { streak, fall: fall / 100 };
}

type Week = { o: number; h: number; l: number; c: number };

function weekStart(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  const day = date.getUTCDay();
  const delta = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - delta);
  return date.toISOString().slice(0, 10);
}

export function weeklyCandles(bars: DailyBar[]): Week[] {
  const ordered = filledBars(bars).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out: Week[] = [];
  let key = "";
  for (const bar of ordered) {
    const start = weekStart(bar[0]);
    const o = bar[1];
    const h = bar[2];
    const l = bar[3];
    const c = bar[4];
    if (![o, h, l, c].every((n) => Number.isFinite(n) && n > 0)) continue;
    if (start !== key) {
      key = start;
      out.push({ o, h, l, c });
      continue;
    }
    const week = out[out.length - 1]!;
    week.h = Math.max(week.h, h);
    week.l = Math.min(week.l, l);
    week.c = c;
  }
  return out;
}

function emaLast(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  for (const value of values) {
    prev = out.length === 0 ? value : value * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

/** True when weekly MACD is under its signal. Null until the window fills. */
function weeklyMacdBelow(closes: number[]): boolean | null {
  if (closes.length < 35) return null;
  const fast = emaLast(closes, 12);
  const slow = emaLast(closes, 26);
  const macd = fast.map((value, i) => value - slow[i]!).slice(25);
  const signal = emaLast(macd, 9);
  if (macd.length < 9) return null;
  return macd[macd.length - 1]! < signal[signal.length - 1]!;
}

function minOf(values: number[]): number {
  return values.reduce((lo, n) => Math.min(lo, n), Infinity);
}

function maxOf(values: number[]): number {
  return values.reduce((hi, n) => Math.max(hi, n), -Infinity);
}

function risingCloses(closes: number[], n: number): boolean {
  if (closes.length < n) return false;
  const slice = closes.slice(-n);
  for (let i = 1; i < slice.length; i++) {
    if (slice[i]! <= slice[i - 1]!) return false;
  }
  return true;
}

/** Weekly candles for a full read (the 40-week average). */
const FULL_WEEKS = 40;
/** A recent listing (SpaceX) gets a read from this many weeks, marked short. */
const MIN_WEEKS = 20;

/**
 * One long-term read from daily OHLCV, oldest first.
 * Forty weekly candles give the full read. A recent listing with 20â€“39 weeks
 * gets a short-history read: the average spans the weeks there are, and the
 * "broken" call (which needs 32 weeks of highs and a 35-week MACD) cannot fire
 * yet. Fewer than 20 weeks returns null.
 */
/**
 * True when the latest bar ends its week: a Friday for shares, a Sunday for
 * a coin that trades at weekends. A holiday Friday leaves the week open until
 * the next Monday's bar arrives.
 */
function lastWeekFinished(bars: DailyBar[]): boolean {
  const last = bars[bars.length - 1];
  if (!last) return false;
  const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
  const weekends = bars.slice(-30).some((b) => {
    const d = weekday(b[0]);
    return d === 0 || d === 6;
  });
  const d = weekday(last[0]);
  return weekends ? d === 0 : d === 5 || d === 6 || d === 0;
}

function rawLongCandleRead(bars: DailyBar[]): Omit<LongCandleRead, "shortHistory"> | null {
  // Read finished weeks only, as on a weekly chart: a Wednesday is not a week.
  const all = weeklyCandles(bars);
  const weeks = lastWeekFinished(bars) ? all : all.slice(0, -1);
  if (weeks.length < MIN_WEEKS) return null;
  const closes = weeks.map((w) => w.c);
  const last = closes[closes.length - 1]!;
  const maPeriod = weeks.length < FULL_WEEKS ? weeks.length - 8 : FULL_WEEKS;
  const maNow = sma(closes, maPeriod);
  const maThen = sma(closes.slice(0, -8), maPeriod);
  const above40w = maNow != null ? last >= maNow : null;
  const maFalling = maNow != null && maThen != null ? maNow < maThen : false;
  const weeklyRsi = rsi(closes, 14);
  const eightWeekReturn =
    closes.length > 8 && closes[closes.length - 9]! > 0
      ? last / closes[closes.length - 9]! - 1
      : null;
  const highWindow = weeks.slice(-156);
  const high = maxOf(highWindow.map((w) => w.h));
  const belowHigh3y = high > 0 ? (high - last) / high : null;
  const recentLows = weeks.slice(-10).map((w) => w.l);
  const priorLows = weeks.slice(-20, -10).map((w) => w.l);
  const higherLow =
    recentLows.length === 10 &&
    priorLows.length === 10 &&
    minOf(recentLows) > minOf(priorLows) * 1.03;
  const recentHighs = weeks.slice(-16).map((w) => w.h);
  const priorHighs = weeks.slice(-32, -16).map((w) => w.h);
  const lowerHighs =
    recentHighs.length === 16 &&
    priorHighs.length === 16 &&
    maxOf(recentHighs) < maxOf(priorHighs) * 0.95;
  const macdBelow = weeklyMacdBelow(closes);
  const rsiLine = rsiSeries(closes, 14);
  const divergence = repeatedBullishDivergence(weeks, closes, rsiLine);
  const flag = formingBreakoutFlag(weeks);
  const bearish = divergence || flag ? null : repeatedBearishDivergence(weeks, closes, rsiLine);
  const signals: LongCandleSignal[] = [];
  if (divergence) signals.push("divergence");
  if (flag) signals.push("flag");
  if (bearish) signals.push("bearish");
  const turnScore =
    eightWeekReturn != null && eightWeekReturn > 0 && belowHigh3y != null && belowHigh3y > 0
      ? eightWeekReturn * belowHigh3y
      : 0;
  let signalScore = turnScore;
  if (divergence) {
    const room = 0.5 + (belowHigh3y ?? 0);
    const hook = (0.05 + (divergence.streak - 2) * 0.03 + Math.min(0.06, divergence.rise)) * room;
    signalScore += Math.min(0.16, hook);
  }
  if (flag) signalScore += 0.05 + flag.tightness * 0.08;
  if (bearish) {
    signalScore = Math.min(0.2, 0.08 + (bearish.streak - 2) * 0.03 + Math.min(0.05, bearish.fall));
  } else if (signals.length >= 2) signalScore *= 1.35;
  const base = {
    weeks: weeks.length,
    weeklyRsi,
    above40w,
    eightWeekReturn,
    belowHigh3y,
    signals,
    signalScore,
  };

  if (divergence) {
    return { ...base, kind: "divergence", stance: stanceOf("divergence"), ...COPY.divergence };
  }
  if (flag) {
    return { ...base, kind: "flag", stance: stanceOf("flag"), ...COPY.flag };
  }
  if (bearish) {
    return { ...base, kind: "distribution", stance: stanceOf("distribution"), ...COPY.distribution };
  }

  const broken =
    above40w === false &&
    maFalling &&
    lowerHighs &&
    macdBelow === true &&
    eightWeekReturn != null &&
    eightWeekReturn < 0;
  if (broken) {
    return { ...base, kind: "broken", stance: stanceOf("broken"), ...COPY.broken };
  }

  const stretched =
    weeklyRsi != null &&
    weeklyRsi >= 70 &&
    belowHigh3y != null &&
    belowHigh3y <= 0.08 &&
    eightWeekReturn != null &&
    eightWeekReturn >= 0.12;
  if (stretched) {
    return { ...base, kind: "stretched", stance: stanceOf("stretched"), ...COPY.stretched };
  }

  const turnedUp =
    eightWeekReturn != null &&
    eightWeekReturn >= 0.04 &&
    (weeklyRsi == null || weeklyRsi < 75) &&
    (belowHigh3y == null || belowHigh3y > 0.12) &&
    (higherLow || risingCloses(closes, 4));
  if (turnedUp) {
    return { ...base, kind: "turned", stance: stanceOf("turned"), ...COPY.turned };
  }

  if (
    weeklyRsi != null &&
    weeklyRsi >= 70 &&
    belowHigh3y != null &&
    belowHigh3y > 0.12 &&
    eightWeekReturn != null &&
    eightWeekReturn > 0
  ) {
    return { ...base, kind: "rebound", stance: stanceOf("rebound"), ...COPY.rebound };
  }

  if (above40w === true && !maFalling && (weeklyRsi == null || weeklyRsi < 70)) {
    return { ...base, kind: "above", stance: stanceOf("above"), ...COPY.above };
  }

  if (eightWeekReturn != null && eightWeekReturn > 0 && (weeklyRsi == null || weeklyRsi < 75)) {
    return { ...base, kind: "bounce", stance: stanceOf("bounce"), ...COPY.bounce };
  }

  return { ...base, kind: "quiet", stance: stanceOf("quiet"), ...COPY.quiet };
}
