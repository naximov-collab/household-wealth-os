/**
 * Retirement brief on Scout. The Worker sends an already-expanded list.
 * Weights, lot dates, and the next deploy stay on this device.
 */

import {
  briefSentence,
  holdingBriefLabel,
  roundTrip,
  sleeveSplit,
  splitSentence,
  type ClassifiedName,
  type HoldingAction,
} from "@investment-tracker/engine";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import type { HoldingOverride } from "@/features/markets/lib/holdingOverrides";
import { holdingKey, type TaggedHolding } from "@/features/markets/lib/portfolioTypes";

export type ScoutBriefSleeve = "income" | "growth";
export type ScoutBriefRole = "build" | "rich" | "broken" | "none";
export type ScoutBriefBand = "cheap" | "typical" | "rich";

export type ScoutBriefRow = {
  symbol: string;
  sleeve: ScoutBriefSleeve | null;
  role: ScoutBriefRole;
  yield: number | null;
  years: number | null;
  payout: number | null;
  band: ScoutBriefBand | null;
  price: number | null;
  cheapPrice: number | null;
  vol: number | null;
  trendUp: boolean | null;
  stretched: boolean;
  nearHigh: boolean;
  why: string | null;
};

export type ScoutBrief = {
  asOf: string;
  gates: { income: boolean; growth: boolean; rebuy: boolean; exit: boolean };
  income: ScoutBriefRow[];
  growth: ScoutBriefRow[];
  held: ScoutBriefRow[];
  incomeNote: string | null;
  growthNote: string | null;
};

const GROWTH_HELD = [
  "TSLA",
  "ASML",
  "ADBE",
  "BIDU",
  "SMCI",
  "MSTR",
  "QUBT",
  "COIN",
  "TTWO",
  "UI",
];

function growthHeld(symbol: string): ScoutBriefRow {
  return {
    symbol,
    sleeve: "growth",
    role: "build",
    yield: null,
    years: null,
    payout: null,
    band: "typical",
    price: 100,
    cheapPrice: 80,
    vol: 0.4,
    trendUp: true,
    stretched: false,
    nearHigh: false,
    why: "typical",
  };
}

/** Sample brief so Demo can show the card without a desktop run. */
export const DEMO_SCOUT_BRIEF: ScoutBrief = {
  asOf: "2026-09-24T00:00:00.000Z",
  gates: { income: true, growth: true, rebuy: true, exit: true },
  income: [
    {
      symbol: "ITX.MC",
      sleeve: "income",
      role: "build",
      yield: 0.031,
      years: 8,
      payout: 0.55,
      band: "cheap",
      price: 42,
      cheapPrice: 36,
      vol: 0.16,
      trendUp: true,
      stretched: false,
      nearHigh: false,
      why: "covered",
    },
  ],
  growth: [
    {
      symbol: "NOVO-B.CO",
      sleeve: "growth",
      role: "build",
      yield: null,
      years: null,
      payout: null,
      band: "cheap",
      price: 80,
      cheapPrice: 62,
      vol: 0.22,
      trendUp: true,
      stretched: false,
      nearHigh: false,
      why: "cheap",
    },
    {
      symbol: "RHM.DE",
      sleeve: "growth",
      role: "build",
      yield: null,
      years: null,
      payout: null,
      band: "cheap",
      price: 500,
      cheapPrice: 410,
      vol: 0.24,
      trendUp: true,
      stretched: false,
      nearHigh: false,
      why: "cheap",
    },
    {
      symbol: "AVGO",
      sleeve: "growth",
      role: "build",
      yield: 0.012,
      years: 4,
      payout: null,
      band: "typical",
      price: 180,
      cheapPrice: 150,
      vol: 0.3,
      trendUp: true,
      stretched: false,
      nearHigh: false,
      why: "typical",
    },
  ],
  held: [
    {
      symbol: "ULVR.L",
      sleeve: "income",
      role: "rich",
      yield: 0.034,
      years: 20,
      payout: 0.6,
      band: "rich",
      price: 46.5,
      cheapPrice: 32,
      vol: 0.14,
      trendUp: true,
      stretched: false,
      nearHigh: false,
      why: "rich",
    },
    {
      symbol: "BMBL",
      sleeve: "growth",
      role: "broken",
      yield: null,
      years: null,
      payout: null,
      band: null,
      price: 2.2,
      cheapPrice: null,
      vol: 0.8,
      trendUp: false,
      stretched: false,
      nearHigh: false,
      why: "soft",
    },
    ...GROWTH_HELD.map(growthHeld),
  ],
  incomeNote: null,
  growthNote: null,
};

export type BriefHoldingInput = {
  symbol: string;
  name: string;
  valueGbp: number;
  newestLot: string | null;
};

export type BriefViewRow = {
  symbol: string;
  name: string;
  action: HoldingAction | "study";
  sentence: string;
  sleeve: ScoutBriefSleeve | null;
};

export type RetirementBriefView = {
  splitText: string;
  income: BriefViewRow[];
  growth: BriefViewRow[];
  holdings: BriefViewRow[];
  incomeEmpty: string | null;
  growthEmpty: string | null;
};

const WHYS = new Set([
  "covered",
  "yield",
  "cheap",
  "typical",
  "rich",
  "cut",
  "soft",
  "thin",
]);

function classifiedOf(row: ScoutBriefRow | null): ClassifiedName {
  const why = row?.why && WHYS.has(row.why) ? row.why : "thin";
  return {
    sleeve: row?.sleeve ?? null,
    role: row?.role ?? "none",
    band: row?.band ?? null,
    why: why as ClassifiedName["why"],
    yield: row?.yield ?? null,
    years: row?.years ?? null,
    payout: row?.payout ?? null,
    price: row?.price ?? null,
    cheapPrice: row?.cheapPrice ?? null,
    valuationPercentile: null,
    vol: row?.vol ?? null,
    trendUp: row?.trendUp ?? null,
    stretched: row?.stretched ?? false,
    nearHigh: row?.nearHigh ?? false,
  };
}

function studyRow(row: ScoutBriefRow): BriefViewRow {
  const name = classifiedOf(row);
  return {
    symbol: row.symbol,
    name: row.symbol,
    action: "study",
    sentence: briefSentence(row.symbol, name, null),
    sleeve: row.sleeve,
  };
}

export function collectBriefHoldings(args: {
  holdings: TaggedHolding[];
  marketValueOf: (owner: string, account: string, stock: string) => number | null;
  getHoldingOverride?: (key: string) => HoldingOverride | undefined;
}): BriefHoldingInput[] {
  const bySymbol = new Map<string, BriefHoldingInput>();
  for (const h of args.holdings) {
    if (!(h.heldQty > 0)) continue;
    if (/spacex/i.test(h.stock)) continue;
    const key = holdingKey(h.owner, h.account, h.stock);
    const meta = resolveHoldingTickerMeta(h.stock, args.getHoldingOverride?.(key));
    const symbol = (meta?.ticker ?? "").trim().toUpperCase();
    if (!symbol || symbol === "SPCX") continue;
    const lots = (h.openLots ?? []).map((lot) => lot.acquiredOn).filter(Boolean).sort();
    const newest = lots.length > 0 ? lots[lots.length - 1]! : null;
    const value = args.marketValueOf(h.owner, h.account, h.stock) ?? 0;
    const prev = bySymbol.get(symbol);
    if (!prev) {
      bySymbol.set(symbol, {
        symbol,
        name: h.stock,
        valueGbp: value > 0 ? value : 0,
        newestLot: newest,
      });
      continue;
    }
    prev.valueGbp += value > 0 ? value : 0;
    if (newest && (!prev.newestLot || newest > prev.newestLot)) prev.newestLot = newest;
  }
  return [...bySymbol.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function buildRetirementBriefView(args: {
  brief: ScoutBrief;
  holdings: BriefHoldingInput[];
  incomeTargetPct: number;
  monthlyDeployGbp: number;
  minHoldDays: number;
  asOf: string;
}): RetirementBriefView {
  const bySymbol = new Map(args.brief.held.map((row) => [row.symbol.toUpperCase(), row]));
  const weights = args.holdings.map((h) => {
    const row = bySymbol.get(h.symbol.toUpperCase());
    const sleeve: "income" | "growth" | "unclassified" =
      row?.sleeve === "income" || row?.sleeve === "growth" ? row.sleeve : "unclassified";
    return { valueGbp: h.valueGbp, sleeve };
  });
  const split = sleeveSplit(weights, args.incomeTargetPct, args.monthlyDeployGbp);
  const holdings = args.holdings.map((h) => {
    const row = bySymbol.get(h.symbol.toUpperCase()) ?? null;
    const name = classifiedOf(row);
    const notional = h.valueGbp > 0 ? h.valueGbp : args.monthlyDeployGbp;
    const exchange = h.symbol.endsWith(".L") ? "LSE" : "US";
    const cost = roundTrip({
      sellProceedsGbp: notional,
      buyNotionalGbp: notional,
      exchange,
    });
    const action = holdingBriefLabel({
      role: name.role,
      lotAcquiredOn: h.newestLot,
      asOf: args.asOf,
      minHoldDays: args.minHoldDays,
      price: name.price,
      cheapPrice: name.cheapPrice,
      roundTripPct: cost.totalPct,
      rebuyGate: args.brief.gates.rebuy,
      exitGate: args.brief.gates.exit,
    });
    return {
      symbol: h.symbol,
      name: h.name,
      action: action.action,
      sentence: briefSentence(h.symbol, name, action),
      sleeve: name.sleeve,
    };
  });
  return {
    splitText: splitSentence(split),
    income: args.brief.income.map(studyRow),
    growth: args.brief.growth.map(studyRow),
    holdings,
    incomeEmpty:
      args.brief.income.length === 0
        ? args.brief.incomeNote ?? "No income name cleared the measured history."
        : null,
    growthEmpty:
      args.brief.growth.length === 0
        ? args.brief.growthNote ?? "No growth name cleared the measured history."
        : null,
  };
}
