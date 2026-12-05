/**
 * Rule backtests over a daily tape — share-count swing scorecard.
 * Pure functions; no I/O. Educational, not advice.
 */

import type { DailyBar } from "./tape.js";
import { closesOf, daysOf, rsi } from "./tape.js";

export type SwingBacktestTrade = {
  side: "sell" | "buy";
  day: string;
  qty: number;
  price: number;
  rsi: number;
};

export type SwingBacktestResult = {
  symbol: string;
  fromDay: string | null;
  toDay: string | null;
  barCount: number;
  sellRsi: number;
  buyRsi: number;
  slicePct: number;
  startShares: number;
  endShares: number;
  /** endShares − startShares (positive = more shares after swings). */
  shareDelta: number;
  trades: SwingBacktestTrade[];
  roundTrips: number;
  /** Round trips where buy-back recovered more shares than sold. */
  shareWins: number;
  hitRate: number | null;
};

/**
 * Walk a daily tape with RSI sell / buy thresholds on a conviction slice.
 * Starts fully invested; sells `slicePct` of the *current* share count on
 * overbought, buys back with the parked cash on oversold.
 */
export function backtestRsiSwing(args: {
  symbol: string;
  bars: DailyBar[];
  sellRsi?: number;
  buyRsi?: number;
  slicePct?: number;
  startShares?: number;
}): SwingBacktestResult {
  const sellRsi = args.sellRsi ?? 70;
  const buyRsi = args.buyRsi ?? 35;
  const slicePct = Math.min(0.5, Math.max(0.05, args.slicePct ?? 0.25));
  const startShares = args.startShares ?? 100;
  const closes = closesOf(args.bars);
  const days = daysOf(args.bars);

  let shares = startShares;
  let cash = 0;
  let sliceOut = false;
  const trades: SwingBacktestTrade[] = [];
  let roundTrips = 0;
  let shareWins = 0;
  let lastSoldQty = 0;

  for (let i = 0; i < closes.length; i++) {
    const prefix = closes.slice(0, i + 1);
    const r = rsi(prefix, 14);
    if (r == null) continue;
    const px = closes[i]!;
    const day = days[i]!;
    if (!(px > 0)) continue;

    if (!sliceOut && r >= sellRsi && shares > 1e-9) {
      const qty = shares * slicePct;
      cash += qty * px;
      shares -= qty;
      sliceOut = true;
      lastSoldQty = qty;
      trades.push({ side: "sell", day, qty, price: px, rsi: r });
      continue;
    }

    if (sliceOut && r <= buyRsi && cash > 1e-9) {
      const qty = cash / px;
      shares += qty;
      cash = 0;
      sliceOut = false;
      roundTrips += 1;
      if (qty > lastSoldQty + 1e-9) shareWins += 1;
      trades.push({ side: "buy", day, qty, price: px, rsi: r });
    }
  }

  if (cash > 1e-9 && closes.length > 0) {
    const px = closes[closes.length - 1]!;
    if (px > 0) {
      shares += cash / px;
      cash = 0;
    }
  }

  return {
    symbol: args.symbol,
    fromDay: days[0] ?? null,
    toDay: days[days.length - 1] ?? null,
    barCount: args.bars.length,
    sellRsi,
    buyRsi,
    slicePct,
    startShares,
    endShares: shares,
    shareDelta: shares - startShares,
    trades,
    roundTrips,
    shareWins,
    hitRate: roundTrips > 0 ? shareWins / roundTrips : null,
  };
}
