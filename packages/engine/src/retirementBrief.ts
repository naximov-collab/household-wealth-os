/**
 * Retirement brief — income sleeve, growth sleeve, and holding actions.
 * Pure functions. Educational, not advice. A price at its high is not a sale.
 */

import { percentileInHistory } from "./fundVal.js";
import { addCalendarDays, calendarDaysBetween } from "./pad.js";
import { annualisedVol, dailyReturns } from "./riskMath.js";
import { bollingerBands, sma } from "./tape.js";

export const BRIEF_LIST_CAP = 8;
export const INCOME_MIN_YIELD = 0.02;
export const INCOME_MIN_YEARS = 5;
export const INCOME_CUT = 0.05;
/** Monthly yields required before a name is cheap or rich versus itself. */
export const MIN_YIELD_POINTS = 36;
export const MIN_VALUATION_POINTS = 5;
/** Top 35% of own yield history. */
export const YIELD_CHEAP_PERCENTILE = 0.65;
/** Bottom 30% of own yield history. */
export const YIELD_RICH_PERCENTILE = 0.3;
/** Same bands as fundVal, on a price multiple (high = expensive). */
export const MULTIPLE_CHEAP = 0.35;
export const MULTIPLE_RICH = 0.7;
/** Payout at or under this, when free cash flow was measured, ranks as covered. */
export const COVERED_PAYOUT = 0.8;

export type DividendYear = { year: number; total: number };

export type BriefTape = {
  aboveMa200: boolean | null;
  aboveMa50w: boolean | null;
  /** 0 at the lower 100-day band, 1 at the upper. Above 1 is past the band. */
  bandPos: number | null;
  weeklyMacdUp: boolean | null;
  mom12m: number | null;
  vol3y: number | null;
  maxDrawdown5y: number | null;
  /** Fraction below the five-year high. 0 means at the high. Context only. */
  belowHigh5y: number | null;
};

export type BriefRole = "build" | "rich" | "broken" | "none";
export type BriefSleeve = "income" | "growth";
export type BriefBand = "cheap" | "typical" | "rich";
export type BriefWhy =
  | "covered"
  | "yield"
  | "cheap"
  | "typical"
  | "rich"
  | "cut"
  | "soft"
  | "thin";

export type ClassifyInput = {
  dividendYears: DividendYear[];
  /** Sum of dividends over the last year, divided by price. */
  trailingYield: number | null;
  /**
   * Monthly trailing yields, older → newer.
   * Do not include the current print; the percentile helper adds it.
   */
  yieldHistory: number[];
  /** Dividends / free cash flow when both were measured. */
  payoutRatio: number | null;
  /** Current price / earnings. High is expensive. */
  valuationMultiple: number | null;
  /** Older multiples, not including the current print. */
  valuationHistory: number[];
  /**
   * True only when the latest two growth prints and the latest two
   * cash-flow prints are each soft versus that series' own history.
   */
  businessBroke: boolean;
  price: number | null;
  tape: BriefTape | null;
};

export type ClassifiedName = {
  sleeve: BriefSleeve | null;
  role: BriefRole;
  band: BriefBand | null;
  why: BriefWhy | null;
  yield: number | null;
  years: number | null;
  payout: number | null;
  price: number | null;
  cheapPrice: number | null;
  valuationPercentile: number | null;
  vol: number | null;
  trendUp: boolean | null;
  stretched: boolean;
  /** At the five-year high. Never a reason to sell on its own. */
  nearHigh: boolean;
};

export type HoldingAction = "hold" | "locked" | "rebuy" | "exit";

export type HoldingActionResult = {
  action: HoldingAction;
  lockedUntil: string | null;
  costsEatGap: boolean;
  gateClosed: "rebuy" | "exit" | null;
};

export type SleeveWeightRow = {
  valueGbp: number;
  sleeve: "income" | "growth" | "unclassified";
};

export type SleeveSplit = {
  incomePct: number;
  growthPct: number;
  unclassifiedPct: number;
  incomeTarget: number;
  growthTarget: number;
  deployIncomeGbp: number;
  deployGrowthGbp: number;
  favours: "income" | "growth" | "both";
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Value at `p` (0–1) inside a sample. */
export function valueAtPercentile(values: number[], p: number): number | null {
  const series = values.filter((v) => Number.isFinite(v));
  if (series.length === 0) return null;
  const sorted = [...series].sort((a, b) => a - b);
  const rank = clamp01(p) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const w = rank - lo;
  return sorted[lo]! * (1 - w) + sorted[hi]! * w;
}

export function consecutiveDividendYears(years: DividendYear[]): number {
  const paid = years.filter((y) => y.total > 0).map((y) => y.year);
  if (paid.length === 0) return 0;
  const set = new Set(paid);
  let y = Math.max(...paid);
  let n = 0;
  while (set.has(y)) {
    n += 1;
    y -= 1;
  }
  return n;
}

/** A drop of more than 5% versus the prior calendar year, inside the last three steps. */
export function dividendCutInLastThreeYears(years: DividendYear[]): boolean {
  const sorted = years
    .filter((y) => Number.isFinite(y.total) && y.total > 0)
    .sort((a, b) => a.year - b.year);
  if (sorted.length < 2) return false;
  const cuts: boolean[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (cur.year !== prev.year + 1) {
      cuts.push(false);
      continue;
    }
    cuts.push(cur.total < prev.total * (1 - INCOME_CUT));
  }
  return cuts.slice(-3).some(Boolean);
}

export function incomeCheapPrice(
  price: number,
  trailingYield: number,
  yieldHistory: number[],
): number | null {
  if (!(price > 0) || !(trailingYield > 0) || yieldHistory.length < MIN_YIELD_POINTS) {
    return null;
  }
  const cheapYield = valueAtPercentile(yieldHistory, YIELD_CHEAP_PERCENTILE);
  if (cheapYield == null || !(cheapYield > 0)) return null;
  return (price * trailingYield) / cheapYield;
}

export function growthCheapPrice(
  price: number,
  multiple: number,
  history: number[],
): number | null {
  if (!(price > 0) || !(multiple > 0) || history.length < MIN_VALUATION_POINTS) {
    return null;
  }
  const cheapMultiple = valueAtPercentile(history, MULTIPLE_CHEAP);
  if (cheapMultiple == null || !(cheapMultiple > 0)) return null;
  return (price / multiple) * cheapMultiple;
}

function yieldBand(trailingYield: number, history: number[]): BriefBand | null {
  if (history.length < MIN_YIELD_POINTS) return null;
  const hit = percentileInHistory(trailingYield, history);
  if (!hit) return null;
  if (hit.percentile >= YIELD_CHEAP_PERCENTILE) return "cheap";
  if (hit.percentile <= YIELD_RICH_PERCENTILE) return "rich";
  return "typical";
}

function multipleBand(
  multiple: number,
  history: number[],
): { band: BriefBand; percentile: number } | null {
  if (history.length < MIN_VALUATION_POINTS) return null;
  const hit = percentileInHistory(multiple, history);
  if (!hit) return null;
  const band: BriefBand =
    hit.percentile <= MULTIPLE_CHEAP
      ? "cheap"
      : hit.percentile >= MULTIPLE_RICH
        ? "rich"
        : "typical";
  return { band, percentile: hit.percentile };
}

function trendUpOf(tape: BriefTape | null): boolean | null {
  if (!tape) return null;
  if (tape.aboveMa200 != null) return tape.aboveMa200;
  return tape.weeklyMacdUp;
}

function trendClearlyDown(tape: BriefTape | null): boolean {
  if (!tape) return false;
  return tape.aboveMa200 === false && tape.weeklyMacdUp === false;
}

function tapeFlags(tape: BriefTape | null): {
  vol: number | null;
  trendUp: boolean | null;
  stretched: boolean;
  nearHigh: boolean;
} {
  return {
    vol: finiteOrNull(tape?.vol3y),
    trendUp: trendUpOf(tape),
    stretched: tape?.bandPos != null && tape.bandPos > 1,
    nearHigh: tape?.belowHigh5y != null && tape.belowHigh5y < 0.02,
  };
}

function emptyName(
  price: number | null,
  flags: ReturnType<typeof tapeFlags>,
  why: BriefWhy | null,
): ClassifiedName {
  return {
    sleeve: null,
    role: "none",
    band: null,
    why,
    yield: null,
    years: null,
    payout: null,
    price,
    cheapPrice: null,
    valuationPercentile: null,
    ...flags,
  };
}

/**
 * One name. Missing history stays `none`. A five-year high does not assign a role.
 * Weekly trend and the Bollinger band can only keep a typical growth name off the build list.
 */
export function classifySymbol(input: ClassifyInput): ClassifiedName {
  const price = finiteOrNull(input.price);
  const flags = tapeFlags(input.tape);
  const years = consecutiveDividendYears(input.dividendYears);
  const cut = dividendCutInLastThreeYears(input.dividendYears);
  const trailing = finiteOrNull(input.trailingYield);
  const payout = finiteOrNull(input.payoutRatio);
  const incomeQualified =
    trailing != null && trailing >= INCOME_MIN_YIELD && years >= INCOME_MIN_YEARS && !cut;

  if (cut && years >= INCOME_MIN_YEARS) {
    return {
      sleeve: "income",
      role: "broken",
      band: trailing != null ? yieldBand(trailing, input.yieldHistory) : null,
      why: "cut",
      yield: trailing,
      years,
      payout,
      price,
      cheapPrice:
        price != null && trailing != null
          ? incomeCheapPrice(price, trailing, input.yieldHistory)
          : null,
      valuationPercentile: null,
      ...flags,
    };
  }

  if (incomeQualified && trailing != null) {
    const band = yieldBand(trailing, input.yieldHistory);
    const cheapPrice =
      price != null ? incomeCheapPrice(price, trailing, input.yieldHistory) : null;
    if (band == null) {
      return {
        sleeve: "income",
        role: "none",
        band: null,
        why: "thin",
        yield: trailing,
        years,
        payout,
        price,
        cheapPrice: null,
        valuationPercentile: null,
        ...flags,
      };
    }
    const covered = payout != null && payout <= COVERED_PAYOUT;
    const role: BriefRole = band === "rich" ? "rich" : "build";
    return {
      sleeve: "income",
      role,
      band,
      why: role === "rich" ? "rich" : covered ? "covered" : "yield",
      yield: trailing,
      years,
      payout,
      price,
      cheapPrice,
      valuationPercentile: null,
      ...flags,
    };
  }

  if (input.businessBroke) {
    return {
      sleeve: "growth",
      role: "broken",
      band: null,
      why: "soft",
      yield: trailing,
      years: years > 0 ? years : null,
      payout,
      price,
      cheapPrice: null,
      valuationPercentile: null,
      ...flags,
    };
  }

  const multiple = finiteOrNull(input.valuationMultiple);
  const valued = multiple != null ? multipleBand(multiple, input.valuationHistory) : null;
  if (multiple == null || valued == null) {
    return {
      ...emptyName(price, flags, null),
      yield: trailing,
      years: years > 0 ? years : null,
      payout,
    };
  }

  const cheapPrice =
    price != null ? growthCheapPrice(price, multiple, input.valuationHistory) : null;
  if (valued.band === "rich") {
    return {
      sleeve: "growth",
      role: "rich",
      band: "rich",
      why: "rich",
      yield: trailing,
      years: years > 0 ? years : null,
      payout,
      price,
      cheapPrice,
      valuationPercentile: valued.percentile,
      ...flags,
    };
  }

  if (valued.band === "typical" && trendClearlyDown(input.tape)) {
    return {
      sleeve: "growth",
      role: "none",
      band: "typical",
      why: "thin",
      yield: trailing,
      years: years > 0 ? years : null,
      payout,
      price,
      cheapPrice,
      valuationPercentile: valued.percentile,
      ...flags,
    };
  }

  return {
    sleeve: "growth",
    role: "build",
    band: valued.band,
    why: valued.band === "cheap" ? "cheap" : "typical",
    yield: trailing,
    years: years > 0 ? years : null,
    payout,
    price,
    cheapPrice,
    valuationPercentile: valued.percentile,
    ...flags,
  };
}

export function pickStudyLists<T extends ClassifiedName & { symbol: string }>(
  rows: T[],
  held: ReadonlySet<string>,
): { income: T[]; growth: T[] } {
  const open = rows.filter((r) => !held.has(r.symbol.toUpperCase()));
  const income = open
    .filter((r) => r.sleeve === "income" && r.role === "build")
    .sort((a, b) => {
      const ac = a.payout != null && a.payout <= COVERED_PAYOUT ? 0 : 1;
      const bc = b.payout != null && b.payout <= COVERED_PAYOUT ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return (b.yield ?? 0) - (a.yield ?? 0);
    })
    .slice(0, BRIEF_LIST_CAP);
  const growth = open
    .filter((r) => r.sleeve === "growth" && r.role === "build")
    .sort(
      (a, b) =>
        (a.valuationPercentile ?? 1) - (b.valuationPercentile ?? 1) ||
        a.symbol.localeCompare(b.symbol),
    )
    .slice(0, BRIEF_LIST_CAP);
  return { income, growth };
}

/**
 * Newest lot under the clock locks a sale. Unknown lot dates do not become a sale.
 * A rich name whose gap does not clear the round trip stays a hold.
 */
export function holdingBriefLabel(args: {
  role: BriefRole;
  lotAcquiredOn: string | null;
  asOf: string;
  minHoldDays: number;
  price: number | null;
  cheapPrice: number | null;
  roundTripPct: number;
  rebuyGate: boolean;
  exitGate: boolean;
}): HoldingActionResult {
  const hold: HoldingActionResult = {
    action: "hold",
    lockedUntil: null,
    costsEatGap: false,
    gateClosed: null,
  };
  const days =
    args.minHoldDays > 0 ? Math.floor(args.minHoldDays) : 30;
  const age =
    args.lotAcquiredOn != null
      ? calendarDaysBetween(args.lotAcquiredOn, args.asOf)
      : null;
  const young = age != null && age < days;
  const lockedUntil =
    young && args.lotAcquiredOn
      ? addCalendarDays(args.lotAcquiredOn, days)
      : null;

  if (args.role === "broken") {
    if (!args.exitGate) return { ...hold, gateClosed: "exit" };
    if (age == null) return hold;
    if (young) {
      return { action: "locked", lockedUntil, costsEatGap: false, gateClosed: null };
    }
    return { action: "exit", lockedUntil: null, costsEatGap: false, gateClosed: null };
  }

  if (args.role === "rich") {
    if (!args.rebuyGate) return { ...hold, gateClosed: "rebuy" };
    const price = args.price;
    const cheap = args.cheapPrice;
    const gap =
      price != null && cheap != null && price > 0 && cheap < price
        ? (price - cheap) / price
        : null;
    if (gap == null || gap <= args.roundTripPct) {
      return {
        ...hold,
        costsEatGap: gap != null && gap > 0 && gap <= args.roundTripPct,
      };
    }
    if (age == null) return hold;
    if (young) {
      return { action: "locked", lockedUntil, costsEatGap: false, gateClosed: null };
    }
    return { action: "rebuy", lockedUntil: null, costsEatGap: false, gateClosed: null };
  }

  return hold;
}

export function sleeveSplit(
  rows: SleeveWeightRow[],
  incomeTarget: number,
  deployGbp: number,
): SleeveSplit {
  const target = clamp01(
    Number.isFinite(incomeTarget) ? Math.min(0.8, Math.max(0.05, incomeTarget)) : 0.3,
  );
  const deploy = Number.isFinite(deployGbp) && deployGbp > 0 ? deployGbp : 0;
  let income = 0;
  let growth = 0;
  let unclassified = 0;
  for (const row of rows) {
    const v = row.valueGbp > 0 && Number.isFinite(row.valueGbp) ? row.valueGbp : 0;
    if (row.sleeve === "income") income += v;
    else if (row.sleeve === "growth") growth += v;
    else unclassified += v;
  }
  const total = income + growth + unclassified;
  if (!(total > 0)) {
    return {
      incomePct: 0,
      growthPct: 0,
      unclassifiedPct: 0,
      incomeTarget: target,
      growthTarget: 1 - target,
      deployIncomeGbp: deploy * target,
      deployGrowthGbp: deploy * (1 - target),
      favours: "both",
    };
  }
  const incomeShort = Math.max(0, target * total - income);
  const growthShort = Math.max(0, (1 - target) * total - growth);
  const short = incomeShort + growthShort;
  let deployIncome = deploy * target;
  let favours: SleeveSplit["favours"] = "both";
  if (short > 1) {
    deployIncome = deploy * (incomeShort / short);
    favours = incomeShort >= growthShort ? "income" : "growth";
  }
  return {
    incomePct: income / total,
    growthPct: growth / total,
    unclassifiedPct: unclassified / total,
    incomeTarget: target,
    growthTarget: 1 - target,
    deployIncomeGbp: deployIncome,
    deployGrowthGbp: deploy - deployIncome,
    favours,
  };
}

function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  out.push(prev);
  for (let i = 1; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

/** Long-window tape. These fields never sell a name by themselves. */
export function technicalsFromCloses(closes: number[]): BriefTape {
  const last = closes.length > 0 ? closes[closes.length - 1]! : null;
  const ma200 = sma(closes, 200);
  const ma50w = sma(closes, 250);
  const bands = bollingerBands(closes, 100, 2);
  const bandPos =
    bands && last != null && bands.upper > bands.lower
      ? (last - bands.lower) / (bands.upper - bands.lower)
      : null;
  const weekly: number[] = [];
  for (let i = 4; i < closes.length; i += 5) weekly.push(closes[i]!);
  let weeklyMacdUp: boolean | null = null;
  if (weekly.length >= 35) {
    const fast = ema(weekly, 12);
    const slow = ema(weekly, 26);
    const macd = fast.map((v, i) => v - slow[i]!).slice(25);
    const signal = ema(macd, 9);
    if (macd.length >= 9) {
      weeklyMacdUp = macd[macd.length - 1]! >= signal[signal.length - 1]!;
    }
  }
  const volWindow = closes.slice(-756);
  const rets = dailyReturns(volWindow);
  const vol3y = rets.length >= 200 ? annualisedVol(rets) : null;
  const window = closes.slice(-1260);
  let peak = window[0] ?? 0;
  let maxDd = 0;
  let high = peak;
  for (const c of window) {
    if (c > peak) peak = c;
    if (c > high) high = c;
    if (peak > 0) maxDd = Math.max(maxDd, (peak - c) / peak);
  }
  const enough = window.length >= 200 && last != null && high > 0;
  const mom12m =
    closes.length > 252 && closes[closes.length - 253]! > 0 && last != null
      ? last / closes[closes.length - 253]! - 1
      : null;
  return {
    aboveMa200: ma200 != null && last != null ? last >= ma200 : null,
    aboveMa50w: ma50w != null && last != null ? last >= ma50w : null,
    bandPos,
    weeklyMacdUp,
    mom12m,
    vol3y,
    maxDrawdown5y: enough ? maxDd : null,
    belowHigh5y: enough ? (high - last!) / high : null,
  };
}

/**
 * Latest two prints on both series are in the soft band of their own history.
 * Needs five points on each series so each print has three earlier ones.
 */
export function latestTwoSoft(growthYoY: number[], fcfYoY: number[]): boolean {
  if (growthYoY.length < 5 || fcfYoY.length < 5) return false;
  const soft = (series: number[], index: number): boolean => {
    const prior = series.slice(0, index).filter((n) => Number.isFinite(n));
    const cur = series[index];
    if (cur == null || !Number.isFinite(cur)) return false;
    const hit = percentileInHistory(cur, prior);
    return hit != null && hit.percentile <= MULTIPLE_CHEAP;
  };
  const a = growthYoY.length;
  const b = fcfYoY.length;
  return (
    soft(growthYoY, a - 1) &&
    soft(growthYoY, a - 2) &&
    soft(fcfYoY, b - 1) &&
    soft(fcfYoY, b - 2)
  );
}

function pct(n: number | null, digits = 1): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  return `${(n * 100).toFixed(digits)}%`;
}

function gbp0(n: number): string {
  return `£${Math.round(n).toLocaleString("en-GB")}`;
}

export function quoteMoney(symbol: string, n: number): string {
  const fmt = n.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol.toUpperCase().endsWith(".L") ? `£${fmt}` : `$${fmt}`;
}

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  const month = MONTHS[(Number(m) || 1) - 1] ?? "";
  return `${Number(d)} ${month} ${y}`;
}

function evidenceBits(name: ClassifiedName): string {
  const bits: string[] = [];
  const yld = pct(name.yield);
  if (yld && name.years != null) {
    bits.push(`Yield ${yld}, paid each of the last ${name.years} years`);
  }
  if (name.payout != null) {
    bits.push(`payout ${pct(name.payout, 0)} of free cash flow`);
  } else if (name.sleeve === "income") {
    bits.push("coverage not measured");
  }
  const vol = pct(name.vol, 0);
  if (vol) bits.push(`3-year swings ${vol}`);
  if (name.trendUp === true) bits.push("trend is up");
  if (name.trendUp === false) bits.push("trend is down");
  if (name.stretched) bits.push("stretched past its 100-day band");
  if (name.nearHigh) bits.push("near its five-year high, which is not a sale");
  return bits.join(". ");
}

/** One sentence for a study row or a holding. */
export function briefSentence(
  symbol: string,
  name: ClassifiedName,
  action: HoldingActionResult | null,
): string {
  const evidence = evidenceBits(name);
  if (action == null) {
    if (name.role === "build" && name.sleeve === "income") {
      return evidence || "Dividend record measured. Coverage may be unknown.";
    }
    if (name.role === "build" && name.sleeve === "growth") {
      const cheap =
        name.band === "cheap"
          ? "Cheap versus its own earnings multiple."
          : "Not rich versus its own earnings multiple.";
      return [cheap, evidence].filter(Boolean).join(" ");
    }
    return evidence || "Measured history is too thin for a label.";
  }
  if (action.action === "locked" && action.lockedUntil) {
    return `Locked until ${prettyDate(action.lockedUntil)}. The newest lot is still inside the 30-day clock.`;
  }
  if (action.action === "exit") {
    const cause =
      name.why === "cut"
        ? "The dividend was cut versus the prior year."
        : "Growth and cash generation are both soft versus its own history.";
    return `Exit. ${cause}`;
  }
  if (action.action === "rebuy" && name.cheapPrice != null) {
    return `Sell to rebuy below ${quoteMoney(symbol, name.cheapPrice)}. Rich versus its own history, and the gap clears dealing costs.`;
  }
  if (action.costsEatGap) {
    return "Hold. Rich versus its own history, but the gap does not clear dealing costs.";
  }
  if (action.gateClosed === "exit") {
    return "Hold. The twelve-month exit check has not cleared, so this stays a hold.";
  }
  if (action.gateClosed === "rebuy") {
    return "Hold. The twelve-month rebuy check has not cleared. A high price on its own is not a reason to leave.";
  }
  if (name.nearHigh) {
    return "Hold. It is near a five-year high, and that alone is not a reason to leave.";
  }
  if (name.why === "thin") {
    return "Hold. Not enough measured history for a stronger read.";
  }
  return "Hold.";
}

export function splitSentence(split: SleeveSplit): string {
  const now = `Income is ${pct(split.incomePct, 0)} of the equity book and growth is ${pct(split.growthPct, 0)}.`;
  const extra =
    split.unclassifiedPct >= 0.05
      ? ` Unclassified is ${pct(split.unclassifiedPct, 0)}.`
      : "";
  const guide = ` The guide is ${pct(split.incomeTarget, 0)} income and ${pct(split.growthTarget, 0)} growth.`;
  const next = ` Of the next ${gbp0(split.deployIncomeGbp + split.deployGrowthGbp)}, about ${gbp0(split.deployIncomeGbp)} goes to income and ${gbp0(split.deployGrowthGbp)} to growth.`;
  return `${now}${extra}${guide}${next}`;
}
