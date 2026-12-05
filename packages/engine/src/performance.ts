/**
 * Performance metrics — split modules for smaller LLM context.
 * Prefer importing a specific file when editing one concern.
 */
export type {
  AllocationRow,
  Cashflow,
  ContributionRow,
  DrawdownPoint,
  EquityPoint,
  MaxDrawdownResult,
  PerformanceReport,
  TwrResult,
} from "./performanceTypes.js";
export { xirr } from "./performanceXirr.js";
export {
  allocationFromAmounts,
  cashflowsFromEvents,
  cashflowsFromTransactions,
  excludedSalesFor,
  contributionAnalysis,
  tradeToInvestorCash,
} from "./performanceCashflows.js";
export { buildEquityCurveFromTransactions } from "./performanceEquity.js";
export {
  buildBenchmarkCurve,
  constantGrowthPriceFn,
  maxDrawdownFromCurve,
  modifiedDietz,
  priceLookupFromSeries,
  timeWeightedReturn,
} from "./performanceReturns.js";
export { buildPerformanceReport } from "./performanceReport.js";
