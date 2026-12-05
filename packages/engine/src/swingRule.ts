/**
 * Alex's swing trim: sell a slice when daily RSI(14) is high, buy it back when
 * RSI has cooled or after a set number of sessions, whichever comes first.
 *
 * Measured the way it pays: a swing gains when the slice buys back more shares
 * than it sold, after the round trip. gain = sell price / buy-back price − 1 − cost.
 * The test uses the live trigger (two closes at or over the sell line) and
 * trades at the next session's open, since a signal is only known at the close.
 * The nightly backtest (scripts/scout-swing-backtest.mjs) and the weekly
 * decision card use these same functions.
 */

import { filledBars, rsiSeries, type DailyBar } from "./tape.js";

export type SwingRule = {
  /** Sell the slice at or above this daily RSI. */
  sellRsi: number;
  /** Buy it back at or below this daily RSI… */
  backRsi: number;
  /** …or after this many sessions. */
  maxDays: number;
};

type SwingTrade = {
  sellDay: string;
  sellPrice: number;
  backDay: string;
  backPrice: number;
  sessions: number;
  /** Fraction of the slice gained (positive = more shares after costs). */
  gain: number;
};

/** "70/50/60": the key the published evidence uses. */
export function swingRuleKey(rule: SwingRule): string {
  return `${rule.sellRsi}/${rule.backRsi}/${rule.maxDays}`;
}

/** Every completed swing the rule would have made, oldest first. */
export function swingRuleHistory(raw: DailyBar[], rule: SwingRule, cost: number): SwingTrade[] {
  const bars = filledBars(raw);
  const closes = bars.map((b) => b[4]);
  const rsi = rsiSeries(closes, 14);
  const out: SwingTrade[] = [];
  const n = closes.length;
  let i = 20;
  while (i < n - 1) {
    const r = rsi[i];
    const prev = rsi[i - 1];
    // The live trigger: two closes in a row at or over the sell line.
    if (r == null || prev == null || r < rule.sellRsi || prev < rule.sellRsi) {
      i += 1;
      continue;
    }
    // Known at the close of day i, so sold at the next open.
    const sell = i + 1;
    let j = sell;
    let cooled = false;
    while (j < n - 1 && j - sell < rule.maxDays) {
      const back = rsi[j];
      if (back != null && back <= rule.backRsi) {
        cooled = true;
        break;
      }
      j += 1;
    }
    // A swing still open at the last bar is not counted as finished.
    if (!cooled && j - sell < rule.maxDays) break;
    // Bought back at the next open after RSI cooled or the time ran out.
    const back = j + 1;
    if (back >= n) break;
    const sellPrice = bars[sell]![1];
    const backPrice = bars[back]![1];
    if (!(sellPrice > 0 && backPrice > 0)) {
      i = back;
      continue;
    }
    out.push({
      sellDay: bars[sell]![0],
      sellPrice,
      backDay: bars[back]![0],
      backPrice,
      sessions: back - sell,
      gain: sellPrice / backPrice - 1 - cost,
    });
    i = back;
  }
  return out;
}

export type SwingRuleNow = {
  rsi: number | null;
  /** RSI at or over the sell line on the last two closes (one close is not enough). */
  sellSignal: boolean;
  /** RSI at or under the buy-back line on the last close. */
  backSignal: boolean;
  lastDay: string | null;
  lastClose: number | null;
};

/** Where the rule stands on the latest bars. */
export function swingRuleNow(bars: DailyBar[], rule: SwingRule): SwingRuleNow {
  if (bars.length < 20) {
    return { rsi: null, sellSignal: false, backSignal: false, lastDay: null, lastClose: null };
  }
  const rsi = rsiSeries(
    bars.map((b) => b[4]),
    14,
  );
  const now = rsi[rsi.length - 1] ?? null;
  const prev = rsi[rsi.length - 2] ?? null;
  const last = bars[bars.length - 1]!;
  return {
    rsi: now,
    sellSignal: now != null && prev != null && now >= rule.sellRsi && prev >= rule.sellRsi,
    backSignal: now != null && now <= rule.backRsi,
    lastDay: last[0],
    lastClose: last[4],
  };
}
