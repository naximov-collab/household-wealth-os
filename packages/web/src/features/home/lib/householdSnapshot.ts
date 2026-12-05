/**
 * Compose Live net-worth lines from all modules (same recipe as Home).
 */

import {
  buildDemoHouseholdLines,
  sumNetWorth,
  type NetWorthLine,
  type NetWorthSnapshot,
} from "@investment-tracker/core";
import { marketsLinesFromSnapshot } from "@/features/markets/lib/marketsNetWorth";
import type { PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";

/** Demo Today takes these from the pages it links to. */
const PAGE_MODULES = new Set([
  "markets",
  "equity-comp",
  "private",
  "crypto",
]);

/** Property, debts, and cash already agree — keep those household lines. */
const AGREED_MODULES = new Set(["property", "liabilities", "cashflow"]);

export function buildLiveNetWorthLines(args: {
  snapshot: PortfolioSnapshot | null;
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  propertyLines: NetWorthLine[];
  liabilityLines: NetWorthLine[];
  equityLines: NetWorthLine[];
  privateLines: NetWorthLine[];
  cryptoLines: NetWorthLine[];
  cashLines: NetWorthLine[];
  /** Bank accounts (cash + cards) — prefer over generic cash line when present */
  bankLines?: NetWorthLine[];
  asOf: string;
}): NetWorthLine[] {
  const markets = marketsLinesFromSnapshot(
    args.snapshot,
    args.marketValueOf,
    args.asOf,
  );
  const bank = args.bankLines ?? [];
  // If bank lines include cashflow module assets, skip single cashLine to avoid double-count
  const bankHasCash = bank.some(
    (l) => l.moduleId === "cashflow" && l.assetValue.amount > 0,
  );
  const cash = bankHasCash ? [] : args.cashLines;
  return [
    ...markets,
    ...args.propertyLines,
    ...args.liabilityLines,
    ...cash,
    ...bank,
    ...args.equityLines,
    ...args.privateLines,
    ...args.cryptoLines,
  ];
}

function composeHouseholdLines(
  isDemo: boolean,
  lines: NetWorthLine[],
): NetWorthLine[] {
  if (!isDemo) return lines;
  return [
    ...lines.filter((l) => PAGE_MODULES.has(l.moduleId)),
    ...buildDemoHouseholdLines().filter((l) => AGREED_MODULES.has(l.moduleId)),
  ];
}

/**
 * Caption on Today's debt mix. The debts book alone drops cards and
 * overdrafts that already sit in the liabilities headline, so the bars
 * would not add up to the number.
 */
export function todayDebtMixTotal(args: {
  netWorthLiabilities: number;
  debtsBookTotal: number;
}): number {
  if (!Number.isFinite(args.netWorthLiabilities)) return args.debtsBookTotal;
  return args.netWorthLiabilities;
}

export function householdNetWorth(args: {
  isDemo: boolean;
  lines: NetWorthLine[];
  asOf: string;
}): NetWorthSnapshot {
  return sumNetWorth(composeHouseholdLines(args.isDemo, args.lines), args.asOf);
}

/** Investable slice for retirement: markets + crypto + cash (+ equity schemes). */
export function investableFromLines(lines: NetWorthLine[]): number {
  const mods = new Set([
    "markets",
    "crypto",
    "cashflow",
    "equity-comp",
  ]);
  return lines
    .filter((l) => mods.has(l.moduleId))
    .reduce((s, l) => s + l.assetValue.amount, 0);
}
