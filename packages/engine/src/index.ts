export { canonicalStock, isTradeRef } from "./canonical.js";
export { buildEvents } from "./events.js";
export {
  parseHlWorkbook,
  inferHlCsvAccountDetail,
  readHlCsvIdentity,
  type HlCsvAccountDetail,
} from "./parseHl.js";
export { processEvents } from "./process.js";
export {
  DEFAULT_MIN_HOLD_DAYS,
  addCalendarDays,
  calendarDaysBetween,
  lotPadStatus,
  summarizeLotsPad,
  todayIso,
  type LotPadStatus,
} from "./pad.js";
export {
  evaluateClearance,
  clearanceExpiresAt,
  refreshClearanceStates,
  hoursRemainingLabel,
  type ClearanceIntent,
  type ClearanceRecord,
  type ClearanceState,
  type ClearanceWindow,
} from "./clearance.js";
export {
  breakEvenBuyBackPrice,
  dealFee,
  fxCharge,
  roundTrip,
  stampDuty,
  type RoundTripArgs,
  type RoundTripCost,
} from "./costs.js";
export {
  DEFAULT_SWING_SLICE_PCT,
  gradeSwingPair,
  openSwingScorecard,
  planSwingSell,
  swingSliceQty,
  type ClosedSwingPair,
  type OpenSwingScorecard,
  type SwingSellPlan,
} from "./swing.js";
export {
  detectSwingPairs,
  pricedLegs,
  regretLedger,
  roundTripStats,
  summariseSwingPairs,
  swingRecordByStock,
  type PairStats,
  type PricedLeg,
  type RegretRow,
  type SwingPair,
} from "./analytics.js";
export {
  annualisedVol,
  beta,
  correlation,
  correlationClusters,
  covariance,
  dailyReturns,
  effectiveBets,
  mean,
  sampleStdev,
  type CorrCluster,
  type ReturnSeries,
} from "./riskMath.js";
export {
  backtestRsiSwing,
  type SwingBacktestResult,
  type SwingBacktestTrade,
} from "./backtest.js";
export {
  GLOBAL_TRACKER_THEME_TARGETS,
  applyScoutTape,
  applyEventOverlay,
  applyInsiderOverlay,
  applySmartMoney13fOverlay,
  applyTrustedTrustOverlay,
  bookPeerTags,
  coverageGaps,
  evaluateWatchConditions,
  filterEventHoldings,
  filterInsiderHoldings,
  filterPeersOfBook,
  filterSmartMoney13fHoldings,
  filterTrustedTrustHoldings,
  normalizeCoverageTheme,
  rankScoutCandidates,
  scoreScoutCandidate,
  scoreLens,
  scoutFieldsFromBars,
  scoutFundamentalsLabel,
  snapshotHasTape,
  themeWeightsFromHoldings,
  watchConditionLabel,
  type CoverageGapRow,
  type InsiderClusterItem,
  type ScoutCandidate,
  type ScoutEventItem,
  type ScoutLensId,
  type ScoutSnapshot,
  type ScoutTapeFields,
  type SmartMoney13fItem,
  type ThemeWeight,
  type WatchCondition,
  type WatchConditionKind,
  type WatchEvalInput,
  type ScoutTapeSplit,
  type WatchEvalResult,
} from "./scout.js";
export {
  buildTapeSplit,
  describeTapeDisagreement,
  lensUsedLine,
  scoutTechnicalTips,
  type HouseholdTapeInput,
  type ScoutTipInput,
  type TapeSplitInput,
} from "./scoutTrust.js";
export {
  BRIEF_LIST_CAP,
  briefSentence,
  classifySymbol,
  consecutiveDividendYears,
  dividendCutInLastThreeYears,
  growthCheapPrice,
  holdingBriefLabel,
  incomeCheapPrice,
  latestTwoSoft,
  pickStudyLists,
  sleeveSplit,
  splitSentence,
  technicalsFromCloses,
  type BriefTape,
  type ClassifiedName,
  type ClassifyInput,
  type HoldingAction,
  type HoldingActionResult,
  type SleeveSplit,
} from "./retirementBrief.js";
export {
  percentileInHistory,
  scoreFundValVsHistory,
  fundValOpportunityScore,
  type FundValMetricKey,
  type FundValHistorySeries,
  type FundValHistory,
  type FundValCurrent,
  type FundValVsOwn,
} from "./fundVal.js";
export {
  buildReviewQueue,
  rankReviewItems,
  reviewScore,
  type CalendarQueueInput,
  type ClearanceQueueInput,
  type DeployQueueInput,
  type EarningsQueueInput,
  type JournalReviewQueueInput,
  type ReadyToLookInput,
  type ReentryQueueInput,
  type ReviewItem,
  type ReviewKind,
} from "./review.js";
export {
  expandLookthrough,
  findLookthroughFund,
  mergeIssuerExposures,
  type IssuerExposureRow,
  type LookthroughFund,
  type LookthroughLine,
  type LookthroughSlice,
} from "./lookthrough.js";
export {
  DEFAULT_CONVICTION_RULES,
  evaluateRules,
  evaluateRulesForSymbol,
  type MarketRule,
  type RuleHit,
  type RuleIntent,
  type RuleKind,
  type RulesContext,
} from "./rules.js";
export {
  atrNow,
  atrSeries,
  filledBars,
  closesOf,
  daysOf,
  range52w,
  rsi,
  sma,
  smaSeries,
  bollingerBands,
  bollingerSeries,
  rsiSeries,
  tapeStats,
  trendVsMas,
  type DailyBar,
  type Range52w,
  type TapeStats,
  type TrendChip,
} from "./tape.js";
export {
  candleCopy,
  earlyCandleCopy,
  longCandleRead,
  weeklyCandles,
  type LongCandleKind,
  type LongCandleRead,
  type LongCandleStance,
} from "./longCandle.js";
export {
  dailyRsiDivergence,
  divergenceSignalScore,
  rsiDivergenceFires,
  type DailyDivergenceRead,
  type DivergenceSide,
} from "./dailyDivergence.js";
export {
  buildDecisions,
  type Decision,
  type DecisionBoard,
  type DecisionContext,
  type DecisionHolding,
  type DecisionInput,
  type DecisionShape,
  type DecisionKind,
  type DecisionLean,
  type DecisionSignal,
  type HoldingStatus,
  type OpenSwing,
  type SwingEvidenceFacts,
} from "./decisions.js";
export {
  swingRuleHistory,
  swingRuleKey,
  swingRuleNow,
  type SwingRule,
  type SwingRuleNow,
} from "./swingRule.js";
export { scanIsStale } from "./scanFreshness.js";
export { finishedBars } from "./session.js";
export {
  RANK_BANDS,
  SCANNER_RULES,
  convictionScore,
  momentumStatus,
  todaysList,
  type MomentumStatus,
  momentum121,
  momentum121At,
  poolPercentile,
  rankBand,
  rankPool,
  stepList,
  totalReturnIndex,
  tradableAt,
  averageTradedValue,
  largeAtTheTime,
  SMALLEST_SHARE_LEFT_OUT,
  type Dividend,
  type ListRules,
  type RankBandId,
  type RankInput,
  type Ranked,
} from "./marketRank.js";
export {
  COIN_TREND_RULES,
  coinTrendNow,
  coinTrendWants,
  type CoinTrendNow,
  type CoinTrendRuleId,
} from "./coinTrend.js";
export {
  DAILY_SIGNALS,
  dailySignalsNow,
  type DailySignalId,
  type DailySignalRead,
  type DailySignalSide,
} from "./dailySignals.js";
export {
  alertKindLabel,
  evaluateSymbolAlertRules,
  type AlertRuleKind,
  type EvaluatedAlert,
  type SymbolAlertRule,
} from "./marketAlerts.js";
export {
  noticeFromStoredAlert,
  reviewKindChip,
  reviewKindNext,
  reviewPrimaryAction,
  ruleIntentLabel,
  type HouseholdNotice,
} from "./householdCopy.js";
export {
  buildClearanceExpiringSessionAlerts,
  buildEarningsSessionAlerts,
  buildReadyToLookSessionAlerts,
  daysUntilIso,
  mergeSessionAlerts,
  sessionAlertKindLabel,
  type ClearanceExpiringInput,
  type EarningsEventInput,
  type SessionAlert,
  type SessionAlertKind,
} from "./sessionAlerts.js";
export {
  validateUploadFile,
  parseAndValidateWorkbook,
  hasBlockingErrors,
  type FileValidationOptions,
  type ValidationIssue,
  type ValidationSeverity,
  type WorkbookParseResult,
} from "./validate.js";
export {
  transactionFingerprint,
  mergeTransactionHistories,
  sortTransactions,
  type MergeHistoryResult,
} from "./history.js";
export {
  allocationFromAmounts,
  buildBenchmarkCurve,
  buildEquityCurveFromTransactions,
  buildPerformanceReport,
  cashflowsFromEvents,
  cashflowsFromTransactions,
  excludedSalesFor,
  constantGrowthPriceFn,
  contributionAnalysis,
  maxDrawdownFromCurve,
  modifiedDietz,
  priceLookupFromSeries,
  timeWeightedReturn,
  tradeToInvestorCash,
  xirr,
  type AllocationRow,
  type Cashflow,
  type ContributionRow,
  type DrawdownPoint,
  type EquityPoint,
  type MaxDrawdownResult,
  type PerformanceReport,
  type TwrResult,
} from "./performance.js";
export type {
  AccountId,
  EventKind,
  HoldingLot,
  IsoDate,
  PortfolioEvent,
  ExcludedSale,
  PortfolioSummary,
  ProcessOutput,
  RawTransaction,
  StockResult,
} from "./types.js";

import { buildEvents } from "./events.js";
import { parseHlWorkbook } from "./parseHl.js";
import { processEvents } from "./process.js";
import {
  hasBlockingErrors,
  parseAndValidateWorkbook,
  validateUploadFile,
  type FileValidationOptions,
  type ValidationIssue,
} from "./validate.js";
import type { ProcessOutput, RawTransaction } from "./types.js";

export interface AnalyseOptions extends FileValidationOptions {
  /** Optional original file name/size/type for upload validation */
  fileMeta?: { name: string; size: number; type?: string };
  /**
   * Account to use when a CSV names neither ISA nor SIPP. Ignored for Excel
   * (the sheet name is the account) and when the file itself is clear.
   */
  csvAccount?: "ISA" | "SIPP";
}

export interface AnalyseWithValidationResult {
  output: ProcessOutput | null;
  /** Raw rows extracted from the workbook (after in-file dedupe) */
  transactions: RawTransaction[];
  issues: ValidationIssue[];
  fileHash?: string;
  stats?: {
    isaRows: number;
    sippRows: number;
    tradeRows: number;
    duplicateRows: number;
    rowsMissingDate: number;
    rowsMissingValue: number;
  };
  sheetNames?: string[];
}

function toBytes(
  data: ArrayBuffer | Uint8Array | { buffer: ArrayBufferLike },
): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Uint8Array) return data;
  return new Uint8Array((data as { buffer: ArrayBufferLike }).buffer);
}

/** End-to-end: HL workbook bytes → positions + summary (no upload meta checks) */
export function analyseHlWorkbook(
  data: ArrayBuffer | Uint8Array | { buffer: ArrayBufferLike },
): ProcessOutput {
  const bytes = toBytes(data);
  const parsed = parseAndValidateWorkbook(bytes);
  const txns =
    parsed.transactions.length > 0
      ? parsed.transactions
      : parseHlWorkbook(bytes);
  return processEvents(buildEvents(txns));
}

/**
 * Full import path with file + workbook validation.
 * Returns null output when blocking errors are present.
 */
export function analyseHlWorkbookValidated(
  data: ArrayBuffer | Uint8Array,
  options: AnalyseOptions = {},
): AnalyseWithValidationResult {
  const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
  const issues: ValidationIssue[] = [];

  if (options.fileMeta) {
    issues.push(...validateUploadFile(options.fileMeta, bytes, options));
  }

  if (hasBlockingErrors(issues)) {
    return { output: null, transactions: [], issues };
  }

  const parsed = parseAndValidateWorkbook(bytes, {
    csvAccount: options.csvAccount,
  });
  issues.push(...parsed.issues);

  if (hasBlockingErrors(issues)) {
    return {
      output: null,
      transactions: parsed.transactions,
      issues,
      stats: parsed.stats,
      sheetNames: parsed.sheetNames,
    };
  }

  if (parsed.transactions.length === 0) {
    return {
      output: null,
      transactions: [],
      issues,
      stats: parsed.stats,
      sheetNames: parsed.sheetNames,
    };
  }

  const output = processEvents(buildEvents(parsed.transactions));
  return {
    output,
    transactions: parsed.transactions,
    issues,
    stats: parsed.stats,
    sheetNames: parsed.sheetNames,
  };
}

/**
 * Bump when the same HL rows would now produce different holdings or profit,
 * so the site rebuilds stored books once from history (no re-upload needed).
 * 3: Unilever’s Dec 2025 ice-cream demerger (1 Magnum share per 5, UK base
 *    cost from the 8 Dec 2025 LSE mids) and the 8-for-9 consolidation
 *    (whole shares; the £37.66 SIPP fraction credit stays a cash distribution).
 * 2: IPO allocations are purchases; sales of shares with no purchase on file
 *    are left out of profit and performance.
 */
export const ENGINE_VERSION = 3;

/** Rebuild portfolio from an already-merged raw transaction history */
export function analyseFromTransactions(
  transactions: RawTransaction[],
): ProcessOutput {
  return processEvents(buildEvents(transactions));
}
