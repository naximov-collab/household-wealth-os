/**
 * Assemble PerformanceReport from open book + cashflows + curve.
 */
import type { IsoDate } from "./types.js";
import type {
  Cashflow,
  EquityPoint,
  PerformanceReport,
} from "./performanceTypes.js";
import {
  allocationFromAmounts,
  contributionAnalysis,
} from "./performanceCashflows.js";
import { xirr } from "./performanceXirr.js";
import {
  maxDrawdownFromCurve,
  modifiedDietz,
  timeWeightedReturn,
} from "./performanceReturns.js";

export function buildPerformanceReport(args: {
  asOf: IsoDate;
  cashflows: Cashflow[];
  openRows: Array<{
    key: string;
    label: string;
    account: string;
    owner?: string;
    realizedPnl: number;
    heldCost: number;
    marketValue: number;
  }>;
  /** All lines incl. closed for realised total */
  allRealizedPnl: number;
  /** Optional pre-built equity curve; otherwise empty */
  equityCurve?: EquityPoint[];
  valuationMethod?: PerformanceReport["valuationMethod"];
  pricedFromHistory?: number | null;
}): PerformanceReport {
  const totalMarketValue = args.openRows.reduce((s, r) => s + r.marketValue, 0);
  const totalHeldCost = args.openRows.reduce((s, r) => s + r.heldCost, 0);
  const totalUnrealised = totalMarketValue - totalHeldCost;
  const contributions = contributionAnalysis(args.openRows);

  const byAccountMap = new Map<string, number>();
  for (const r of args.openRows) {
    byAccountMap.set(
      r.account,
      (byAccountMap.get(r.account) ?? 0) + r.marketValue,
    );
  }
  const allocationByAccount = allocationFromAmounts(
    [...byAccountMap.entries()].map(([account, amount]) => ({
      key: account,
      label: account,
      amount,
    })),
  );

  // Full open book (no top-N cut) so UI can group by ticker without losing lines
  const allocationByHolding = allocationFromAmounts(
    args.openRows.map((r) => ({
      key: r.key,
      label: r.owner ? `${r.label} (${r.owner})` : r.label,
      amount: r.marketValue,
    })),
  );

  const external = args.cashflows.filter(
    (c) => c.label !== "Terminal market value",
  );
  const netExternalCash = external.reduce((s, c) => s + c.amount, 0);
  const dates = external.map((c) => c.date).sort();

  const xirrAnnual = xirr(args.cashflows);

  const equityCurve = args.equityCurve ?? [];
  const twr = timeWeightedReturn(equityCurve);
  const dd = maxDrawdownFromCurve(equityCurve);

  let modifiedDietzPeriod: number | null = null;
  let modifiedDietzAnnual: number | null = null;
  if (equityCurve.length >= 2) {
    const sorted = equityCurve.slice().sort((a, b) => a.date.localeCompare(b.date));
    // Curve points are post-trade; opening value must exclude that day's flow,
    // which modifiedDietz weights separately (externalCash is investor-signed).
    const first = sorted[0];
    const md = modifiedDietz({
      beginValue: Math.max(0, first.marketValue + first.externalCash),
      endValue: sorted[sorted.length - 1].marketValue,
      beginDate: sorted[0].date,
      endDate: sorted[sorted.length - 1].date,
      externalCashflows: external,
    });
    modifiedDietzPeriod = md.periodReturn;
    modifiedDietzAnnual = md.annualized;
  }

  return {
    asOf: args.asOf,
    xirrAnnual,
    twrAnnual: twr.annualized,
    twrTotal: twr.totalReturn,
    modifiedDietz: modifiedDietzPeriod,
    modifiedDietzAnnual,
    maxDrawdown: dd.maxDrawdown,
    maxDrawdownPeakDate: dd.peakDate,
    maxDrawdownTroughDate: dd.troughDate,
    simpleUnrealisedReturn:
      totalHeldCost > 1e-6 ? totalUnrealised / totalHeldCost : null,
    totalMarketValue,
    totalHeldCost,
    totalUnrealised,
    totalRealized: args.allRealizedPnl,
    netExternalCash,
    cashflowCount: args.cashflows.length,
    firstCashDate: dates[0] ?? null,
    lastCashDate: dates[dates.length - 1] ?? null,
    contributions,
    allocationByAccount,
    allocationByHolding,
    equityCurve,
    drawdownSeries: dd.series,
    valuationMethod: args.valuationMethod ?? "cost_proxy",
    pricedFromHistory: args.pricedFromHistory ?? null,
  };
}


