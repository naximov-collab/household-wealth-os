/**
 * M11 Stress testing — shock scenarios on net worth + cash runway.
 * Educational only.
 */

import { cashRunwayMonths, monthlyEssentials, type CashflowBook } from "./cashflow";
import { gbp, round2 } from "./money";
import { sumNetWorth } from "./netWorth";
import type { ModuleId, NetWorthLine, NetWorthSnapshot } from "./types";

export type StressShock = {
  id: string;
  label: string;
  description?: string;
  /** e.g. -0.30 for −30% equities */
  equityPct?: number;
  housePct?: number;
  privatePct?: number;
  cryptoPct?: number;
  /** Add to mortgage/loan rates as decimal, e.g. 0.02 = +2% */
  rateAddPct?: number;
  /** Months of lost regular income (cashflow) */
  incomeGapMonths?: number;
};

export const STRESS_PRESETS: StressShock[] = [
  {
    id: "equity-20",
    label: "Equities −20%",
    description: "Public markets and equity schemes",
    equityPct: -0.2,
  },
  {
    id: "equity-30",
    label: "Equities −30%",
    equityPct: -0.3,
  },
  {
    id: "house-15",
    label: "House prices −15%",
    housePct: -0.15,
  },
  {
    id: "rates-2",
    label: "Rates +2%",
    description: "Higher debt service · rough cashflow hit",
    rateAddPct: 0.02,
  },
  {
    id: "income-3",
    label: "Income gap 3 months",
    incomeGapMonths: 3,
  },
  {
    id: "private-50",
    label: "Private marks −50%",
    privatePct: -0.5,
  },
  {
    id: "recession",
    label: "Recession pack",
    description: "Equities −30% · house −15% · rates +2% · income gap 3m",
    equityPct: -0.3,
    housePct: -0.15,
    rateAddPct: 0.02,
    incomeGapMonths: 3,
    privatePct: -0.25,
    cryptoPct: -0.4,
  },
];

const EQUITY_MODULES: ModuleId[] = ["markets", "equity-comp"];

function scaleAsset(
  line: NetWorthLine,
  factor: number,
): NetWorthLine {
  if (line.assetValue.amount <= 0 || factor === 1) return line;
  return {
    ...line,
    assetValue: gbp(round2(line.assetValue.amount * factor)),
    confidence: "low",
  };
}

export function applyStressToLines(
  lines: NetWorthLine[],
  shock: StressShock,
): NetWorthLine[] {
  return lines.map((line) => {
    if (line.liabilityValue.amount > 0) return line;

    if (
      shock.equityPct != null &&
      EQUITY_MODULES.includes(line.moduleId)
    ) {
      return scaleAsset(line, 1 + shock.equityPct);
    }
    if (shock.housePct != null && line.moduleId === "property") {
      return scaleAsset(line, 1 + shock.housePct);
    }
    if (shock.privatePct != null && line.moduleId === "private") {
      return scaleAsset(line, 1 + shock.privatePct);
    }
    if (shock.cryptoPct != null && line.moduleId === "crypto") {
      return scaleAsset(line, 1 + shock.cryptoPct);
    }
    // Recession pack equity also hits crypto if cryptoPct set separately
    if (
      shock.equityPct != null &&
      shock.cryptoPct == null &&
      line.moduleId === "crypto"
    ) {
      return scaleAsset(line, 1 + shock.equityPct);
    }
    return line;
  });
}

/**
 * Rough extra monthly cost when rates rise: debt balances × rateAdd / 12.
 * (Illustrative — not a full remortgage model.)
 */
export function extraMonthlyDebtService(
  lines: NetWorthLine[],
  rateAddPct: number,
): number {
  if (rateAddPct <= 0) return 0;
  const debt = lines.reduce((s, l) => s + l.liabilityValue.amount, 0);
  return round2((debt * rateAddPct) / 12);
}

export interface StressResult {
  shock: StressShock;
  baseline: NetWorthSnapshot;
  stressed: NetWorthSnapshot;
  nwDelta: number;
  nwDeltaPct: number | null;
  runwayMonthsBefore: number;
  runwayMonthsAfter: number;
  extraDebtServiceMonthly: number;
  incomeGapCashHit: number;
  /** Years to recover NW if real return r (default 5%) */
  recoveryYearsAt5pct: number | null;
  narrative: string;
}

export function runStressTest(args: {
  lines: NetWorthLine[];
  asOf: string;
  cashBook?: CashflowBook;
  shock: StressShock;
  /** Monthly income for income-gap cash hit */
  monthlyIncome?: number;
}): StressResult {
  const baseline = sumNetWorth(args.lines, args.asOf);
  const stressedLines = applyStressToLines(args.lines, args.shock);
  const stressed = sumNetWorth(stressedLines, args.asOf);

  const essentials = args.cashBook
    ? monthlyEssentials(args.cashBook.items)
    : 0;
  const cash = args.cashBook?.cashBalance ?? 0;
  const runwayBefore = cashRunwayMonths(cash, essentials);

  const extraDebt = extraMonthlyDebtService(
    args.lines,
    args.shock.rateAddPct ?? 0,
  );
  const incomeGap = args.shock.incomeGapMonths ?? 0;
  const monthlyInc = args.monthlyIncome ?? 0;
  const incomeGapCashHit = round2(incomeGap * monthlyInc);

  // Approximate cash after stress for runway: cash − income gap + no extra for rates on runway calc use higher essentials
  const stressedEssentials = essentials + extraDebt;
  const stressedCash = Math.max(0, cash - incomeGapCashHit);
  const runwayAfter = cashRunwayMonths(stressedCash, stressedEssentials);

  const nwDelta = round2(stressed.netWorth.amount - baseline.netWorth.amount);
  const nwDeltaPct =
    baseline.netWorth.amount !== 0
      ? nwDelta / Math.abs(baseline.netWorth.amount)
      : null;

  const loss = Math.max(0, -nwDelta);
  let recoveryYearsAt5pct: number | null = null;
  if (loss > 0 && stressed.netWorth.amount > 0) {
    // years for portfolio to grow loss back at 5% real: (1.05)^y * NW = NW + loss
    const ratio =
      (stressed.netWorth.amount + loss) / stressed.netWorth.amount;
    recoveryYearsAt5pct = round2(Math.log(ratio) / Math.log(1.05));
  }

  const narrative = buildStressNarrative({
    shock: args.shock,
    baselineNw: baseline.netWorth.amount,
    stressedNw: stressed.netWorth.amount,
    nwDelta,
    runwayBefore,
    runwayAfter,
    extraDebt,
    incomeGapCashHit,
    recoveryYearsAt5pct,
  });

  return {
    shock: args.shock,
    baseline,
    stressed,
    nwDelta,
    nwDeltaPct,
    runwayMonthsBefore: runwayBefore,
    runwayMonthsAfter: runwayAfter,
    extraDebtServiceMonthly: extraDebt,
    incomeGapCashHit,
    recoveryYearsAt5pct,
    narrative,
  };
}

function buildStressNarrative(args: {
  shock: StressShock;
  baselineNw: number;
  stressedNw: number;
  nwDelta: number;
  runwayBefore: number;
  runwayAfter: number;
  extraDebt: number;
  incomeGapCashHit: number;
  recoveryYearsAt5pct: number | null;
}): string {
  const parts: string[] = [];
  parts.push(
    `${args.shock.label}: net worth £${Math.round(args.baselineNw).toLocaleString("en-GB")} → £${Math.round(args.stressedNw).toLocaleString("en-GB")} (${args.nwDelta >= 0 ? "+" : ""}£${Math.round(args.nwDelta).toLocaleString("en-GB")}).`,
  );
  if (args.runwayBefore > 0 || args.runwayAfter > 0) {
    parts.push(
      `Cash runway ~${args.runwayBefore.toFixed(1)} → ${args.runwayAfter.toFixed(1)} months of essentials.`,
    );
  }
  if (args.extraDebt > 0) {
    parts.push(
      `Rough extra debt service ~£${Math.round(args.extraDebt).toLocaleString("en-GB")}/mo.`,
    );
  }
  if (args.incomeGapCashHit > 0) {
    parts.push(
      `Income gap cash hit ~£${Math.round(args.incomeGapCashHit).toLocaleString("en-GB")}.`,
    );
  }
  if (args.recoveryYearsAt5pct != null) {
    parts.push(
      `At ~5% real return, roughly ${args.recoveryYearsAt5pct.toFixed(1)} years to rebuild the NW drop (illustrative).`,
    );
  }
  parts.push("Educational stress only — not a forecast or advice.");
  return parts.join(" ");
}

/** Combine multiple shocks into one (max severity / sum where makes sense). */
export function mergeShocks(shocks: StressShock[]): StressShock {
  if (shocks.length === 0) {
    return { id: "none", label: "No shock" };
  }
  if (shocks.length === 1) return shocks[0];
  return {
    id: "custom",
    label: shocks.map((s) => s.label).join(" + "),
    equityPct: minDefined(shocks.map((s) => s.equityPct)),
    housePct: minDefined(shocks.map((s) => s.housePct)),
    privatePct: minDefined(shocks.map((s) => s.privatePct)),
    cryptoPct: minDefined(shocks.map((s) => s.cryptoPct)),
    rateAddPct: sumDefined(shocks.map((s) => s.rateAddPct)),
    incomeGapMonths: maxDefined(shocks.map((s) => s.incomeGapMonths)),
  };
}

function minDefined(vals: (number | undefined)[]): number | undefined {
  const n = vals.filter((v): v is number => v != null);
  return n.length ? Math.min(...n) : undefined;
}
function maxDefined(vals: (number | undefined)[]): number | undefined {
  const n = vals.filter((v): v is number => v != null);
  return n.length ? Math.max(...n) : undefined;
}
function sumDefined(vals: (number | undefined)[]): number | undefined {
  const n = vals.filter((v): v is number => v != null);
  return n.length ? n.reduce((a, b) => a + b, 0) : undefined;
}
