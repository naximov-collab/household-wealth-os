/**
 * M10 Retirement planner — long-horizon educational projection.
 * Not regulated advice; simple real-return model.
 */

import { round2 } from "./money";

export interface RetirementAssumptions {
  /** Current age (household primary planner) */
  currentAge: number;
  targetAge: number;
  /** Desired spend in today's £ per year */
  annualSpendToday: number;
  inflationPct: number;
  /** Real return bands (after inflation) as decimals e.g. 0.03 */
  realReturnCautious: number;
  realReturnBase: number;
  realReturnOptimistic: number;
  /** Investable portfolio today (pensions + ISA + GIA sketch) */
  portfolioToday: number;
  /** Monthly contribution to portfolio until retirement */
  monthlyContribution: number;
  /** State pension / other income at retirement, today's £ / year */
  otherIncomeAnnualToday: number;
  /** Years to project after retirement */
  yearsInRetirement: number;
}

export interface RetirementYearPoint {
  age: number;
  yearIndex: number;
  portfolioCautious: number;
  portfolioBase: number;
  portfolioOptimistic: number;
  /** Desired spend in that year's £ (inflated) */
  spendNominal: number;
  phase: "accumulation" | "drawdown";
}

export interface RetirementPlanResult {
  assumptions: RetirementAssumptions;
  yearsToRetirement: number;
  path: RetirementYearPoint[];
  /** Portfolio at target age (base) */
  portfolioAtRetirementBase: number;
  /** Inflated annual spend at retirement */
  spendAtRetirement: number;
  /** Net of other income — portfolio draw needed at retirement year 0 */
  portfolioDrawNeededAtRetirement: number;
  /**
   * Simple “safe” withdrawal: 4% of portfolio at retirement (illustrative).
   */
  sustainableSpendFromPortfolioBase: number;
  /** Gap: positive = shortfall in annual spend capacity vs target (today's £) */
  annualGapToday: number;
  /** Extra monthly savings to close gap (rough, base return) */
  extraMonthlyToCloseGap: number | null;
  /** Ages where base portfolio hits ~0 in drawdown (if any) */
  depletesAtAge: number | null;
  narrative: string;
}

function growYear(
  portfolio: number,
  realReturn: number,
  contributionAnnual: number,
): number {
  // Contributions mid-year approximation
  return round2(
    (portfolio + contributionAnnual / 2) * (1 + realReturn) +
      contributionAnnual / 2,
  );
}

function drawYear(
  portfolio: number,
  realReturn: number,
  draw: number,
): number {
  const afterGrowth = portfolio * (1 + realReturn);
  return round2(Math.max(0, afterGrowth - draw));
}

export function projectRetirement(
  a: RetirementAssumptions,
): RetirementPlanResult {
  const yearsToRetirement = Math.max(0, Math.round(a.targetAge - a.currentAge));
  const path: RetirementYearPoint[] = [];

  let pc = a.portfolioToday;
  let pb = a.portfolioToday;
  let po = a.portfolioToday;
  const contribAnnual = a.monthlyContribution * 12;

  // Accumulation
  for (let y = 0; y <= yearsToRetirement; y++) {
    const age = a.currentAge + y;
    const spendNominal = round2(
      a.annualSpendToday * Math.pow(1 + a.inflationPct, y),
    );
    path.push({
      age,
      yearIndex: y,
      portfolioCautious: pc,
      portfolioBase: pb,
      portfolioOptimistic: po,
      spendNominal,
      phase: "accumulation",
    });
    if (y < yearsToRetirement) {
      pc = growYear(pc, a.realReturnCautious, contribAnnual);
      pb = growYear(pb, a.realReturnBase, contribAnnual);
      po = growYear(po, a.realReturnOptimistic, contribAnnual);
    }
  }

  const portfolioAtRetirementBase = pb;
  const spendAtRetirement = round2(
    a.annualSpendToday *
      Math.pow(1 + a.inflationPct, yearsToRetirement),
  );
  const otherAtRet = round2(
    a.otherIncomeAnnualToday *
      Math.pow(1 + a.inflationPct, yearsToRetirement),
  );
  const portfolioDrawNeededAtRetirement = round2(
    Math.max(0, spendAtRetirement - otherAtRet),
  );
  const sustainableSpendFromPortfolioBase = round2(
    portfolioAtRetirementBase * 0.04,
  );
  // Portfolio is grown at real returns, so 4% of it is already in today's £
  const needFromPortfolioToday = round2(
    Math.max(0, a.annualSpendToday - a.otherIncomeAnnualToday),
  );
  const annualGapToday = round2(
    needFromPortfolioToday - sustainableSpendFromPortfolioBase,
  );

  let extraMonthlyToCloseGap: number | null = null;
  if (annualGapToday > 0 && yearsToRetirement > 0) {
    // FV annuity of extra monthly at base real return for yearsToRetirement
    const r = a.realReturnBase / 12;
    const n = yearsToRetirement * 12;
    // extra capital needed at retirement (today's £) ≈ annualGapToday / 0.04
    const capitalGap = annualGapToday / 0.04;
    if (r > 0 && n > 0) {
      extraMonthlyToCloseGap = round2(
        (capitalGap * r) / (Math.pow(1 + r, n) - 1),
      );
    } else {
      extraMonthlyToCloseGap = round2(capitalGap / n);
    }
  } else if (annualGapToday <= 0) {
    extraMonthlyToCloseGap = 0;
  }

  // Drawdown phase (base band only for depletion; all three paths drawn).
  // Portfolio compounds at real returns, so the draw is the today's-£ need;
  // spendNominal is the inflated figure for display only.
  const draw = needFromPortfolioToday;
  let depletesAtAge: number | null = null;
  for (let y = 1; y <= a.yearsInRetirement; y++) {
    const age = a.targetAge + y;
    const spendNominal = round2(
      a.annualSpendToday * Math.pow(1 + a.inflationPct, yearsToRetirement + y),
    );
    pc = drawYear(pc, a.realReturnCautious, draw);
    pb = drawYear(pb, a.realReturnBase, draw);
    po = drawYear(po, a.realReturnOptimistic, draw);
    if (depletesAtAge == null && pb <= 1) {
      depletesAtAge = age;
    }
    path.push({
      age,
      yearIndex: yearsToRetirement + y,
      portfolioCautious: pc,
      portfolioBase: pb,
      portfolioOptimistic: po,
      spendNominal,
      phase: "drawdown",
    });
  }

  const narrative = buildRetirementNarrative({
    a,
    yearsToRetirement,
    portfolioAtRetirementBase,
    spendAtRetirement,
    sustainableSpendFromPortfolioBase,
    annualGapToday,
    extraMonthlyToCloseGap,
    depletesAtAge,
  });

  return {
    assumptions: a,
    yearsToRetirement,
    path,
    portfolioAtRetirementBase,
    spendAtRetirement,
    portfolioDrawNeededAtRetirement,
    sustainableSpendFromPortfolioBase,
    annualGapToday,
    extraMonthlyToCloseGap,
    depletesAtAge,
    narrative,
  };
}

function buildRetirementNarrative(args: {
  a: RetirementAssumptions;
  yearsToRetirement: number;
  portfolioAtRetirementBase: number;
  spendAtRetirement: number;
  sustainableSpendFromPortfolioBase: number;
  annualGapToday: number;
  extraMonthlyToCloseGap: number | null;
  depletesAtAge: number | null;
}): string {
  const parts: string[] = [];
  parts.push(
    `Retire at ${args.a.targetAge} in ~${args.yearsToRetirement} years: base portfolio ~£${Math.round(args.portfolioAtRetirementBase).toLocaleString("en-GB")}.`,
  );
  parts.push(
    `Target spend ~£${Math.round(args.a.annualSpendToday).toLocaleString("en-GB")}/yr in today's money (~£${Math.round(args.spendAtRetirement).toLocaleString("en-GB")} then); 4% rule suggests ~£${Math.round(args.sustainableSpendFromPortfolioBase).toLocaleString("en-GB")}/yr from portfolio in today's money (illustrative).`,
  );
  if (args.annualGapToday > 100) {
    parts.push(
      `Rough shortfall vs target ~£${Math.round(args.annualGapToday).toLocaleString("en-GB")}/yr in today's money.`,
    );
    if (args.extraMonthlyToCloseGap != null && args.extraMonthlyToCloseGap > 0) {
      parts.push(
        `Order-of-magnitude extra saving ~£${Math.round(args.extraMonthlyToCloseGap).toLocaleString("en-GB")}/mo (base return).`,
      );
    }
  } else {
    parts.push("On these assumptions, base path looks near or above a simple 4% spend target.");
  }
  if (args.depletesAtAge != null) {
    parts.push(
      `Base drawdown may deplete around age ${args.depletesAtAge} if spend stays on target (sensitive to returns).`,
    );
  }
  parts.push("Educational model only — not financial advice.");
  return parts.join(" ");
}

export function defaultRetirementAssumptions(
  portfolioToday = 0,
): RetirementAssumptions {
  return {
    currentAge: 40,
    targetAge: 60,
    annualSpendToday: 40_000,
    inflationPct: 0.025,
    realReturnCautious: 0.02,
    realReturnBase: 0.04,
    realReturnOptimistic: 0.06,
    portfolioToday,
    monthlyContribution: 1_500,
    otherIncomeAnnualToday: 11_500,
    yearsInRetirement: 30,
  };
}
