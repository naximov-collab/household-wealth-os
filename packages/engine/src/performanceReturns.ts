/**
 * TWR, drawdown, Modified Dietz, benchmark curves.
 */
import type { IsoDate } from "./types.js";
import type {
  Cashflow,
  DrawdownPoint,
  EquityPoint,
  MaxDrawdownResult,
  TwrResult,
} from "./performanceTypes.js";
import { yearFraction } from "./performanceTypes.js";

/**
 * Flow-stripped sub-period return between consecutive curve points:
 * r = (V_i − CF_i_portfolio) / V_{i-1} − 1, CF_portfolio = −externalCash.
 * Null when there is no capital base to measure against.
 */
function subPeriodReturn(prev: EquityPoint, cur: EquityPoint): number | null {
  const v0 = prev.marketValue;
  if (v0 < 1e-6) return null;
  // Portfolio cash flow today: buys inject cash (+), sells extract (−)
  const portfolioCf = -cur.externalCash;
  const r = (cur.marketValue - portfolioCf) / v0 - 1;
  if (!Number.isFinite(r)) return null;
  // Clamp absurd single-day moves from data noise
  return Math.max(-0.99, Math.min(r, 10));
}

/**
 * True time-weighted return from an equity curve with external cash at point dates.
 * Sub-period i: r = (V_i − CF_i_portfolio) / V_{i-1} − 1
 * where CF_portfolio = −externalCash (investor buy → portfolio receives cash).
 */
export function timeWeightedReturn(points: EquityPoint[]): TwrResult {
  if (points.length < 2) {
    return { totalReturn: null, annualized: null, subPeriods: 0, years: null };
  }
  const sorted = points.slice().sort((a, b) => a.date.localeCompare(b.date));
  let growth = 1;
  let periods = 0;

  for (let i = 1; i < sorted.length; i++) {
    const rc = subPeriodReturn(sorted[i - 1], sorted[i]);
    if (rc == null) continue;
    growth *= 1 + rc;
    periods += 1;
  }

  if (periods === 0) {
    return { totalReturn: null, annualized: null, subPeriods: 0, years: null };
  }

  const totalReturn = growth - 1;
  const years = yearFraction(sorted[0].date, sorted[sorted.length - 1].date);
  const annualized =
    years > 1 / 365 && growth > 0
      ? Math.pow(growth, 1 / years) - 1
      : totalReturn;

  return {
    totalReturn,
    annualized: Number.isFinite(annualized) ? annualized : null,
    subPeriods: periods,
    years: years > 0 ? years : null,
  };
}

/**
 * Peak-to-trough drawdown on the flow-stripped growth index (chain-linked
 * sub-period returns), so deposits are not peaks and withdrawals are not losses.
 * `peakValue` is the peak expressed at the current capital base (MV / (1 + dd)).
 */
export function maxDrawdownFromCurve(points: EquityPoint[]): MaxDrawdownResult {
  const sorted = points.slice().sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) {
    return {
      maxDrawdown: null,
      peakDate: null,
      troughDate: null,
      series: [],
    };
  }

  let index = 1;
  let peak = 1;
  let peakDate = sorted[0].date;
  let maxDd = 0;
  let maxPeakDate = peakDate;
  let maxTroughDate = peakDate;
  const series: DrawdownPoint[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (i > 0) {
      const r = subPeriodReturn(sorted[i - 1], p);
      if (r != null) index *= 1 + r;
    }
    if (index > peak) {
      peak = index;
      peakDate = p.date;
    }
    const dd = index / peak - 1;
    series.push({
      date: p.date,
      drawdown: dd,
      peakValue: dd > -1 ? p.marketValue / (1 + dd) : p.marketValue,
      marketValue: p.marketValue,
    });
    if (dd < maxDd) {
      maxDd = dd;
      maxPeakDate = peakDate;
      maxTroughDate = p.date;
    }
  }

  return {
    maxDrawdown: maxDd,
    peakDate: maxPeakDate,
    troughDate: maxTroughDate,
    series,
  };
}

/**
 * Modified Dietz: (EMV − BMV − CF) / (BMV + Σ w_i CF_i)
 * CF is portfolio-signed (inflow +). Weights by time remaining in period.
 */
export function modifiedDietz(args: {
  beginValue: number;
  endValue: number;
  beginDate: IsoDate;
  endDate: IsoDate;
  /** Investor-signed cashflows (BUY negative) during period — not including terminal MV */
  externalCashflows: Cashflow[];
}): { periodReturn: number | null; annualized: number | null } {
  const { beginValue, endValue, beginDate, endDate } = args;
  const years = yearFraction(beginDate, endDate);
  if (years <= 0) return { periodReturn: null, annualized: null };

  let netCfPortfolio = 0;
  let weighted = 0;
  for (const c of args.externalCashflows) {
    if (c.date < beginDate || c.date > endDate) continue;
    if (c.label === "Terminal market value") continue;
    const portfolioCf = -c.amount; // buy → + into portfolio
    netCfPortfolio += portfolioCf;
    const w = 1 - yearFraction(beginDate, c.date) / years;
    weighted += portfolioCf * Math.max(0, Math.min(1, w));
  }

  const denom = beginValue + weighted;
  if (Math.abs(denom) < 1e-6) return { periodReturn: null, annualized: null };
  const periodReturn = (endValue - beginValue - netCfPortfolio) / denom;
  if (!Number.isFinite(periodReturn)) {
    return { periodReturn: null, annualized: null };
  }
  const annualized =
    periodReturn > -1 && years > 1 / 365
      ? Math.pow(1 + periodReturn, 1 / years) - 1
      : periodReturn;
  return {
    periodReturn,
    annualized: Number.isFinite(annualized) ? annualized : null,
  };
}

/**
 * Grow a unitised benchmark with the same external cash as the portfolio.
 * `priceOn(date)` returns index level (any currency-consistent units).
 */
export function buildBenchmarkCurve(
  externalCashflows: Cashflow[],
  args: {
    asOf: IsoDate;
    priceOn: (date: IsoDate) => number | null;
    terminalDate?: IsoDate;
  },
): EquityPoint[] {
  const terminal = args.terminalDate ?? args.asOf;
  const flows = externalCashflows
    .filter((c) => c.label !== "Terminal market value" && c.amount !== 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  let units = 0;
  const points: EquityPoint[] = [];
  const byDate = new Map<string, number>();
  for (const f of flows) {
    byDate.set(f.date, (byDate.get(f.date) ?? 0) + f.amount);
  }
  const dates = [...byDate.keys()].sort();
  if (!dates.includes(terminal)) dates.push(terminal);
  dates.sort();

  for (const date of dates) {
    const investorCf = byDate.get(date) ?? 0;
    const px = args.priceOn(date);
    if (px == null || px <= 0) {
      // carry last value if we have units
      const last = points[points.length - 1];
      points.push({
        date,
        marketValue: last?.marketValue ?? 0,
        heldCost: last?.heldCost ?? 0,
        externalCash: investorCf,
      });
      continue;
    }
    if (investorCf < 0) {
      // buy benchmark with cash put into portfolio
      units += -investorCf / px;
    } else if (investorCf > 0 && units > 0) {
      // proportional sell of benchmark units
      const value = units * px;
      const sell = Math.min(investorCf, value);
      units -= sell / px;
    }
    const mv = units * px;
    points.push({
      date,
      marketValue: mv,
      heldCost: mv, // not meaningful for bench
      externalCash: investorCf,
    });
  }

  return points;
}

/** Constant annual growth price path from a start date (index = 1 at start). */
export function constantGrowthPriceFn(
  startDate: IsoDate,
  annualRate: number,
): (date: IsoDate) => number {
  return (date: IsoDate) => {
    const y = yearFraction(startDate, date);
    if (!Number.isFinite(y)) return 1;
    return Math.pow(1 + annualRate, Math.max(0, y));
  };
}

/** Lookup price from a sparse series (forward-fill). */
export function priceLookupFromSeries(
  series: Array<{ date: IsoDate; price: number }>,
): (date: IsoDate) => number | null {
  const sorted = series
    .filter((p) => p.price > 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return () => null;
  return (date: IsoDate) => {
    if (date < sorted[0].date) return sorted[0].price;
    let lo = sorted[0].price;
    for (const p of sorted) {
      if (p.date > date) break;
      lo = p.price;
    }
    return lo;
  };
}

