/**
 * Performance domain types (XIRR / TWR / allocation).
 */
import type { IsoDate } from "./types.js";

export interface Cashflow {
  date: IsoDate;
  /** Investor-signed: negative = money into portfolio, positive = money out */
  amount: number;
  label?: string;
}

export interface ContributionRow {
  key: string;
  label: string;
  account: string;
  owner?: string;
  realizedPnl: number;
  unrealisedPnl: number;
  /** realized + unrealised */
  totalContribution: number;
  marketValue: number;
  heldCost: number;
  /** Share of total open market value (0–1) */
  weight: number;
}

export interface AllocationRow {
  key: string;
  label: string;
  amount: number;
  weight: number;
}

export interface EquityPoint {
  date: IsoDate;
  /** Synthetic portfolio market value after that day's trades */
  marketValue: number;
  heldCost: number;
  /** Investor-signed external cash that day (BUY negative, SELL positive) */
  externalCash: number;
}

export interface DrawdownPoint {
  date: IsoDate;
  /** Drawdown from peak as fraction (0 = at peak, -0.2 = −20%) */
  drawdown: number;
  peakValue: number;
  marketValue: number;
}

export interface TwrResult {
  /** Product of sub-period returns − 1 (not annualised) */
  totalReturn: number | null;
  /** Annualised TWR (e.g. 0.12 = 12%) */
  annualized: number | null;
  subPeriods: number;
  /** Years from first to last curve point */
  years: number | null;
}

export interface MaxDrawdownResult {
  maxDrawdown: number | null;
  peakDate: IsoDate | null;
  troughDate: IsoDate | null;
  series: DrawdownPoint[];
}

export interface PerformanceReport {
  asOf: IsoDate;
  xirrAnnual: number | null;
  /** Time-weighted return (annualised), from synthetic equity curve */
  twrAnnual: number | null;
  /** Non-annualised TWR over full span */
  twrTotal: number | null;
  /** Modified Dietz for whole period (not annualised unless noted) */
  modifiedDietz: number | null;
  modifiedDietzAnnual: number | null;
  /** Worst peak-to-trough on synthetic MV curve (fraction, e.g. −0.18) */
  maxDrawdown: number | null;
  maxDrawdownPeakDate: IsoDate | null;
  maxDrawdownTroughDate: IsoDate | null;
  /** (MV − cost) / cost for open book when cost > 0 */
  simpleUnrealisedReturn: number | null;
  totalMarketValue: number;
  totalHeldCost: number;
  totalUnrealised: number;
  totalRealized: number;
  /** Sum of absolute buy cash − sell cash (approx capital still at work + withdrawn) */
  netExternalCash: number;
  cashflowCount: number;
  firstCashDate: IsoDate | null;
  lastCashDate: IsoDate | null;
  contributions: ContributionRow[];
  allocationByAccount: AllocationRow[];
  allocationByHolding: AllocationRow[];
  /** Synthetic equity curve (mark-to-today when historical prices missing) */
  equityCurve: EquityPoint[];
  drawdownSeries: DrawdownPoint[];
  /** How MV on intermediate dates was estimated */
  valuationMethod: "mark_to_today" | "cost_proxy" | "mixed" | "historical";
  /**
   * Of every holding valued on a curve date, the share priced from that day's
   * real close (the rest use today's price, the trade price or cost). Null
   * when nothing was valued.
   */
  pricedFromHistory?: number | null;
}

const MS_PER_DAY = 86_400_000;

function parseDate(iso: IsoDate): number {
  const t = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(t) ? t : NaN;
}

export function yearFraction(from: IsoDate, to: IsoDate): number {
  return (parseDate(to) - parseDate(from)) / (365.25 * MS_PER_DAY);
}
