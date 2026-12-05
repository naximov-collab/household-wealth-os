/**
 * Fundamentals card — Yahoo quoteSummary + seed proxies + fund_val vs own history.
 */

import {
  fundValOpportunityScore,
  scoreFundValVsHistory,
  type FundValHistory,
  type FundValVsOwn,
} from "@investment-tracker/engine";
import fundValHistoryFile from "../data/fund-val-history.json";
import { fetchYahooFundamentals, isYahooSymbol } from "./yahoo";
import { readTapeSeries } from "./tape";
import { seedEntryForSymbol } from "./universe";

export type FundamentalsPayload = {
  symbol: string;
  name: string | null;
  currency: string | null;
  /** From seed when present; null for unknown names. */
  growthProxy: number | null;
  qualityProxy: number | null;
  forwardPe: number | null;
  trailingPe: number | null;
  pegRatio: number | null;
  revenueGrowth: number | null;
  profitMargins: number | null;
  /** Free cash flow / revenue when Yahoo prints both. */
  fcfMargin: number | null;
  earningsDate: string | null;
  exDividendDate: string | null;
  rsi: number | null;
  drawdownFromHigh: number | null;
  /** UK/EU names may only have summary fields. */
  summaryOnly: boolean;
  /** Current marks versus the name's own history (fund_val). */
  vsOwnHistory: FundValVsOwn[];
  /** 0–1 opportunity tilt from vs-own-history (higher = cheaper/stronger). */
  fundValScore: number | null;
  asOf: string;
};

type HistoryFile = {
  items?: Record<
    string,
    Partial<
      Record<
        "forwardPe" | "pegRatio" | "revenueGrowth" | "fcfMargin",
        number[]
      >
    >
  >;
};

function historyForSymbol(symbol: string): FundValHistory {
  const row = (fundValHistoryFile as HistoryFile).items?.[symbol.toUpperCase()];
  if (!row) return {};
  const out: FundValHistory = {};
  for (const key of [
    "forwardPe",
    "pegRatio",
    "revenueGrowth",
    "fcfMargin",
  ] as const) {
    const values = row[key];
    if (Array.isArray(values) && values.length > 0) {
      out[key] = { values: values.filter((v) => Number.isFinite(v)) };
    }
  }
  return out;
}

function rsiFromBars(bars: import("./yahoo").DailyBar[]): number | null {
  const closes = bars.map((b) => b[4]);
  if (closes.length < 15) return null;
  let gain = 0;
  let loss = 0;
  const period = 14;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (d < 0 ? -d : 0)) / period;
  }
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

export async function buildFundamentals(
  db: D1Database,
  symbol: string,
): Promise<FundamentalsPayload | null> {
  if (!isYahooSymbol(symbol)) return null;
  const seed = seedEntryForSymbol(symbol);
  const yahoo = await fetchYahooFundamentals(symbol);
  const tape = await readTapeSeries(db, symbol);
  const bars = tape?.bars ?? [];
  const last = bars[bars.length - 1];
  let drawdown: number | null = null;
  if (bars.length > 0 && last) {
    const window = bars.slice(-252);
    let high = -Infinity;
    for (const b of window) if (b[2] > high) high = b[2];
    if (high > 0) drawdown = Math.max(0, (high - last[4]) / high);
  }
  const summaryOnly =
    symbol.endsWith(".L") ||
    symbol.includes(".MC") ||
    symbol.includes(".DE") ||
    symbol.includes(".PA") ||
    symbol.includes(".CO");

  const forwardPe = yahoo?.forwardPe ?? null;
  const pegRatio = yahoo?.pegRatio ?? null;
  const revenueGrowth = yahoo?.revenueGrowth ?? null;
  const profitMargins = yahoo?.profitMargins ?? null;
  const fcfMargin = yahoo?.fcfMargin ?? null;

  const vsOwnHistory = scoreFundValVsHistory(
    {
      forwardPe,
      pegRatio,
      revenueGrowth,
      fcfMargin,
    },
    historyForSymbol(symbol),
  );
  const scored = vsOwnHistory.filter((r) => r.band !== "thin");
  const fundValScore =
    scored.length > 0 ? fundValOpportunityScore(vsOwnHistory) : null;

  return {
    symbol: symbol.toUpperCase(),
    name: yahoo?.name ?? seed?.name ?? null,
    currency: yahoo?.currency ?? tape?.currency ?? null,
    growthProxy: seed?.growth ?? yahoo?.revenueGrowth ?? null,
    qualityProxy: seed?.quality ?? yahoo?.profitMargins ?? null,
    forwardPe,
    trailingPe: yahoo?.trailingPe ?? null,
    pegRatio,
    revenueGrowth,
    profitMargins,
    fcfMargin,
    earningsDate: yahoo?.earningsDate ?? null,
    exDividendDate: yahoo?.exDividendDate ?? null,
    rsi: bars.length ? rsiFromBars(bars) : null,
    drawdownFromHigh: drawdown,
    summaryOnly,
    // Thin bands stay out of the card — score still ignores them.
    vsOwnHistory: scored,
    fundValScore,
    asOf: new Date().toISOString(),
  };
}
