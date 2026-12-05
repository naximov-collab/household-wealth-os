/**
 * Coin trend rules: when Bitcoin or Ether is above or below its trend line.
 * Two rules, frozen before the live record started (1 December 2026):
 *
 * - 200-day average: in when the daily close is above its 200-day average,
 *   out when below. Decided on each finished daily close.
 * - 20-week average: in when the weekly close (Sunday, UTC) is above its
 *   20-week average, out when below. Decided on each finished week.
 *
 * Pure and lookahead-free: the decision on bar i reads bars 0..i only. The
 * nightly coin lab (scripts/coin-lab.mjs) and the site share it. Bars must be
 * finished (a coin's "today" bar is still trading).
 */

import type { DailyBar } from "./tape.js";

export type CoinTrendRuleId = "sma200" | "wk20";

export const COIN_TREND_RULES: ReadonlyArray<{ id: CoinTrendRuleId; name: string; rules: string }> = [
  {
    id: "sma200",
    name: "200-day average",
    rules: "Out when a day closes below the 200-day average of closes; back in when a day closes above it.",
  },
  {
    id: "wk20",
    name: "20-week average",
    rules: "Out when a week closes (Sunday, UTC) below the 20-week average of weekly closes; back in when a week closes above it.",
  },
];

const isSunday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

/**
 * Per bar: true (be in), false (be out), or null (not enough history yet).
 * The weekly rule decides on Sundays and carries that decision through the week.
 */
export function coinTrendWants(bars: readonly DailyBar[], rule: CoinTrendRuleId): Array<boolean | null> {
  const out: Array<boolean | null> = new Array(bars.length).fill(null);
  if (rule === "sma200") {
    let sum = 0;
    for (let i = 0; i < bars.length; i++) {
      sum += bars[i]![4];
      if (i >= 200) sum -= bars[i - 200]![4];
      if (i >= 199) out[i] = bars[i]![4] > sum / 200;
    }
    return out;
  }
  const weekly: number[] = [];
  let current: boolean | null = null;
  for (let i = 0; i < bars.length; i++) {
    if (isSunday(bars[i]![0])) {
      weekly.push(bars[i]![4]);
      if (weekly.length >= 20) {
        const avg = weekly.slice(-20).reduce((s, v) => s + v, 0) / 20;
        current = bars[i]![4] > avg;
      }
    }
    out[i] = current;
  }
  return out;
}

export type CoinTrendNow = {
  rule: CoinTrendRuleId;
  in: boolean;
  /** Day of the close that set the current side. */
  since: string;
  /** The trend line at the last decision. */
  average: number;
  close: number;
};

/** Where the coin stands on a rule at the last finished bar. Null without enough history. */
export function coinTrendNow(bars: readonly DailyBar[], rule: CoinTrendRuleId): CoinTrendNow | null {
  const wants = coinTrendWants(bars, rule);
  const last = wants.length - 1;
  const now = wants[last];
  if (now == null) return null;
  let since = last;
  while (since > 0 && wants[since - 1] === now) since -= 1;
  // The weekly rule's side was set on a Sunday close; walk back to it.
  if (rule === "wk20") while (since < last && !isSunday(bars[since]![0])) since += 1;
  let decided = last;
  if (rule === "wk20") while (decided > 0 && !isSunday(bars[decided]![0])) decided -= 1;
  return {
    rule,
    in: now,
    since: bars[since]![0],
    average: trendLine(bars, rule, decided),
    close: bars[decided]![4],
  };
}

function trendLine(bars: readonly DailyBar[], rule: CoinTrendRuleId, i: number): number {
  if (rule === "sma200") {
    return bars.slice(i - 199, i + 1).reduce((s, b) => s + b[4], 0) / 200;
  }
  const closes = bars.slice(0, i + 1).filter((b) => isSunday(b[0])).map((b) => b[4]);
  return closes.slice(-20).reduce((s, v) => s + v, 0) / 20;
}
