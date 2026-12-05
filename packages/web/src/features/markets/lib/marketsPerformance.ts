/**
 * Build PerformanceReport from Live portfolio snapshot + transaction history.
 * Includes synthetic equity curve (mark-to-today), TWR, drawdown.
 */

import {
  buildEquityCurveFromTransactions,
  buildPerformanceReport,
  cashflowsFromTransactions,
  excludedSalesFor,
  type ExcludedSale,
  type DailyBar,
  type PerformanceReport,
  type RawTransaction,
} from "@investment-tracker/engine";
import { getOwnerRawTransactions } from "@/features/markets/lib/historyStore";
import {
  holdingKey,
  isOpenHolding,
  type OwnerTag,
  type PortfolioSnapshot,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import { currentDate } from "@investment-tracker/core";
import type { TickerMeta } from "@investment-tracker/shared";

/** Build day → £/share maps from daily tape for historical equity curve. */
export function historicalGbpFromTape(args: {
  tapeBySymbol: Record<string, DailyBar[]>;
  stockToMeta: Record<string, TickerMeta | null>;
  fx: { usdGbp: number; eurGbp: number };
}): Record<string, Map<string, number>> {
  const out: Record<string, Map<string, number>> = {};
  for (const [stock, meta] of Object.entries(args.stockToMeta)) {
    if (!meta?.ticker) continue;
    const bars = args.tapeBySymbol[meta.ticker];
    if (!bars?.length) continue;
    const fx =
      meta.ccy === "USD"
        ? args.fx.usdGbp
        : meta.ccy === "EUR"
          ? args.fx.eurGbp
          : 1;
    const scale = meta.scale ?? 1;
    const byDay = new Map<string, number>();
    for (const b of bars) {
      byDay.set(b[0], b[4] * scale * fx);
    }
    if (byDay.size > 0) out[stock] = byDay;
  }
  return out;
}

export function collectOwnerTransactions(
  owners: OwnerTag[] | "ALL",
): RawTransaction[] {
  const list: OwnerTag[] =
    owners === "ALL" ? ["Alex", "Sam"] : owners;
  const out: RawTransaction[] = [];
  for (const o of list) {
    out.push(...getOwnerRawTransactions(o));
  }
  return out;
}

/**
 * Sales left out of performance, worked out per person: the merged list would
 * let one person's holding cover the other's transferred-in shares.
 */
function collectOwnerExcludedSales(owners: OwnerTag[] | "ALL"): ExcludedSale[] {
  const list: OwnerTag[] = owners === "ALL" ? ["Alex", "Sam"] : owners;
  return list.flatMap((o) => excludedSalesFor(getOwnerRawTransactions(o)));
}

/** £/share marks keyed by holding stock name for equity curve. */
function marksFromHoldings(
  open: TaggedHolding[],
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null,
): Record<string, number> {
  const marks: Record<string, number> = {};
  for (const h of open) {
    if (h.heldQty <= 1e-9) continue;
    const mv = marketValueOf(h.owner, h.account, h.stock);
    if (mv != null && mv > 0) {
      marks[h.stock] = mv / h.heldQty;
    }
  }
  return marks;
}

export function buildMarketsPerformance(args: {
  snapshot: PortfolioSnapshot;
  ownerFilter: "ALL" | OwnerTag;
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  asOf?: string;
  tapeBySymbol?: Record<string, DailyBar[]>;
  fx?: { usdGbp: number; eurGbp: number };
  stockToMeta?: Record<string, TickerMeta | null>;
}): PerformanceReport {
  const asOf =
    args.asOf ??
    args.snapshot.pricesAsOf?.slice(0, 10) ??
    currentDate();

  const holdings =
    args.ownerFilter === "ALL"
      ? args.snapshot.holdings
      : args.snapshot.holdings.filter((h) => h.owner === args.ownerFilter);

  const open = holdings.filter(isOpenHolding);
  const openRows = open.map((h: TaggedHolding) => {
    const mv =
      args.marketValueOf(h.owner, h.account, h.stock) ?? h.heldCost;
    return {
      key: holdingKey(h.owner, h.account, h.stock),
      label: h.stock,
      account: String(h.account),
      owner: h.owner,
      realizedPnl: h.realizedPnl,
      heldCost: h.heldCost,
      marketValue: mv,
    };
  });

  const allRealizedPnl = holdings.reduce((s, h) => s + h.realizedPnl, 0);
  const totalMv = openRows.reduce((s, r) => s + r.marketValue, 0);

  const owners =
    args.ownerFilter === "ALL"
      ? ("ALL" as const)
      : ([args.ownerFilter] as OwnerTag[]);
  const txns = collectOwnerTransactions(owners);
  const excludedSales = collectOwnerExcludedSales(owners);
  const cashflows = cashflowsFromTransactions(
    txns,
    {
      date: asOf,
      amount: totalMv,
    },
    excludedSales,
  );
  const external = cashflows.filter((c) => c.label !== "Terminal market value");
  // Holdings with no ledger have no return. A one-point curve would print a
  // largest fall of zero; leave the figures blank instead of borrowing another book.
  if (external.length === 0) {
    return buildPerformanceReport({
      asOf,
      cashflows: [],
      openRows,
      allRealizedPnl,
      equityCurve: [],
      valuationMethod: "cost_proxy",
    });
  }

  const marks = marksFromHoldings(open, args.marketValueOf);
  const historicalGbpPerShare =
    args.tapeBySymbol && args.stockToMeta && args.fx
      ? historicalGbpFromTape({
          tapeBySymbol: args.tapeBySymbol,
          stockToMeta: args.stockToMeta,
          fx: args.fx,
        })
      : undefined;
  const { points: equityCurve, valuationMethod, pricedFromHistory } =
    buildEquityCurveFromTransactions(txns, {
      asOf,
      marksGbpPerShare: marks,
      historicalGbpPerShare,
      terminalMarketValue: totalMv,
      excludedSales,
    });

  return buildPerformanceReport({
    asOf,
    cashflows,
    openRows,
    allRealizedPnl,
    equityCurve,
    valuationMethod,
    pricedFromHistory,
  });
}

/** Sentence both pages use when the open book has no transaction history. */
export const RETURN_UNAVAILABLE = "Return is not available";

/** True when the report was built from external cash movements, not a blank ledger. */
export function returnIsAvailable(report: PerformanceReport): boolean {
  return report.firstCashDate != null;
}

/**
 * Largest fall to print. Null when there is no history, so a one-point
 * curve cannot show as 0%.
 */
export function largestFallToPrint(report: PerformanceReport): number | null {
  if (!returnIsAvailable(report)) return null;
  return report.maxDrawdown;
}

/** External + terminal cashflows for benchmark compare (from same history as report). */
export function buildMarketsCashflows(args: {
  snapshot: PortfolioSnapshot;
  ownerFilter: "ALL" | OwnerTag;
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  asOf?: string;
}): import("@investment-tracker/engine").Cashflow[] {
  const report = buildMarketsPerformance(args);
  const owners = args.ownerFilter === "ALL" ? ("ALL" as const) : [args.ownerFilter];
  return cashflowsFromTransactions(
    collectOwnerTransactions(owners),
    {
      date: report.asOf,
      amount: report.totalMarketValue,
    },
    collectOwnerExcludedSales(owners),
  );
}
