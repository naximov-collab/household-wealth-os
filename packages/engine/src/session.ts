/**
 * Finished trading days only. Prices refresh through the day, so the latest
 * daily bar is often a session still trading; a signal read on it can vanish
 * by the close. Drop that bar until the market has closed.
 */

import type { DailyBar } from "./tape.js";

/** Close plus a buffer for late prints, in the market's own time zone. */
const MARKETS = {
  US: { timeZone: "America/New_York", doneMinutes: 16 * 60 + 30 },
  UK: { timeZone: "Europe/London", doneMinutes: 17 * 60 },
  EU: { timeZone: "Europe/Paris", doneMinutes: 18 * 60 },
  JP: { timeZone: "Asia/Tokyo", doneMinutes: 15 * 60 + 30 },
  /** Coins trade every day; their daily candle closes at midnight UTC. */
  COIN: { timeZone: "UTC", doneMinutes: 24 * 60 },
} as const;

function marketOf(symbol: string): (typeof MARKETS)[keyof typeof MARKETS] {
  const s = symbol.toUpperCase();
  if (/-(GBP|USD|EUR)$/.test(s)) return MARKETS.COIN;
  if (s.endsWith(".L")) return MARKETS.UK;
  if (s.endsWith(".T")) return MARKETS.JP;
  if (/\.[A-Z]{1,3}$/.test(s)) return MARKETS.EU;
  return MARKETS.US;
}

function localDayAndMinutes(now: Date, timeZone: string): { day: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** The bars without today's, while that market is still trading. */
export function finishedBars(symbol: string, bars: DailyBar[], now: Date = new Date()): DailyBar[] {
  const last = bars[bars.length - 1];
  if (!last) return bars;
  const market = marketOf(symbol);
  const local = localDayAndMinutes(now, market.timeZone);
  if (last[0] < local.day) return bars;
  if (last[0] === local.day && local.minutes >= market.doneMinutes) return bars;
  return bars.slice(0, -1);
}
