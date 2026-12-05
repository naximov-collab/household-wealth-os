/**
 * Wire engine analytics to portfolio events for Performance / Risk / Insights.
 */

import {
  detectSwingPairs,
  effectiveBets,
  regretLedger,
  roundTripStats,
  summariseSwingPairs,
  swingRecordByStock,
  type PairStats,
  type PortfolioEvent,
  type RegretRow,
  type SwingPair,
} from "@investment-tracker/engine";
import { lookupTicker } from "@investment-tracker/shared";
import {
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";

export type TradeRecordSummary = {
  swings: PairStats;
  roundTrips: PairStats;
  pairs: SwingPair[];
  byStock: Array<{ stock: string; pairCount: number; totalShareDelta: number }>;
  topRegret: RegretRow[];
};

export function buildTradeRecord(
  events: PortfolioEvent[],
  todayPriceByStock: Record<string, number | null | undefined> = {},
): TradeRecordSummary {
  const pairs = detectSwingPairs(events);
  return {
    swings: summariseSwingPairs(pairs),
    roundTrips: roundTripStats(events),
    pairs,
    byStock: swingRecordByStock(pairs).slice(0, 8),
    topRegret: regretLedger(events, todayPriceByStock).slice(0, 8),
  };
}

export function holdingWeights(
  holdings: TaggedHolding[],
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null,
): Array<{
  stock: string;
  ticker: string | null;
  weight: number;
  value: number;
}> {
  const open = holdings.filter(isOpenHolding);
  const rows = open.map((h) => {
    const mv = marketValueOf(h.owner, h.account, h.stock);
    const value = mv != null && mv > 0 ? mv : Math.max(0, h.heldCost);
    const ticker = lookupTicker(h.stock)?.ticker ?? null;
    return { stock: h.stock, ticker, value };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!(total > 0)) return [];
  return rows
    .map((r) => ({ ...r, weight: r.value / total }))
    .sort((a, b) => b.weight - a.weight);
}

export function bookEffectiveBets(
  holdings: TaggedHolding[],
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null,
): number | null {
  return effectiveBets(
    holdingWeights(holdings, marketValueOf).map((r) => r.weight),
  );
}

export function isEmployerName(stock: string, ticker: string | null): boolean {
  const u = stock.toUpperCase();
  if (u.includes("ACME")) return true;
  const t = (ticker ?? "").toUpperCase();
  return t === "ACME.L" || t === "ACME";
}

export type IssuerExposure = {
  label: string;
  marketsValue: number;
  equitySchemeValue: number;
  total: number;
  pctOfLiquid: number | null;
};

export function employerExposure(args: {
  holdings: TaggedHolding[];
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  equitySchemeValue: number;
  liquidNetWorth: number;
}): IssuerExposure {
  let marketsValue = 0;
  for (const h of args.holdings.filter(isOpenHolding)) {
    const ticker = lookupTicker(h.stock)?.ticker ?? null;
    if (!isEmployerName(h.stock, ticker)) continue;
    const mv = args.marketValueOf(h.owner, h.account, h.stock);
    marketsValue += mv != null && mv > 0 ? mv : Math.max(0, h.heldCost);
  }
  const total = marketsValue + Math.max(0, args.equitySchemeValue);
  return {
    label: "Employer (shares + ShareSave)",
    marketsValue,
    equitySchemeValue: Math.max(0, args.equitySchemeValue),
    total,
    pctOfLiquid:
      args.liquidNetWorth > 0 ? total / args.liquidNetWorth : null,
  };
}
