import { describe, expect, it } from "vitest";
import { gbp } from "../src/money";
import {
  STRESS_PRESETS,
  applyStressToLines,
  runStressTest,
} from "../src/stress";
import {
  defaultRetirementAssumptions,
  projectRetirement,
} from "../src/retirement";
import type { NetWorthLine } from "../src/types";
import type { CashflowBook } from "../src/cashflow";

const sampleLines: NetWorthLine[] = [
  {
    id: "m",
    moduleId: "markets",
    label: "ISA",
    person: "alex",
    assetValue: gbp(100_000),
    liabilityValue: gbp(0),
    liquidity: "daily",
    asOf: "2026-08-04",
    confidence: "high",
  },
  {
    id: "p",
    moduleId: "property",
    label: "Home",
    person: "joint",
    assetValue: gbp(400_000),
    liabilityValue: gbp(0),
    liquidity: "illiquid",
    asOf: "2026-08-04",
    confidence: "medium",
  },
  {
    id: "d",
    moduleId: "liabilities",
    label: "Mortgage",
    person: "joint",
    assetValue: gbp(0),
    liabilityValue: gbp(200_000),
    liquidity: "locked",
    asOf: "2026-08-04",
    confidence: "high",
  },
];

const sampleCash: CashflowBook = {
  cashBalance: 12_000,
  emergencyMonthsTarget: 3,
  items: [
    {
      id: "1",
      label: "Pay",
      kind: "income",
      amount: 5000,
      cadence: "monthly",
      person: "alex",
    },
    {
      id: "2",
      label: "Bills",
      kind: "bill",
      amount: 3000,
      cadence: "monthly",
      person: "joint",
    },
  ],
};

describe("stress", () => {
  it("equity shock cuts markets not property", () => {
    const shocked = applyStressToLines(sampleLines, {
      id: "e",
      label: "eq",
      equityPct: -0.3,
    });
    const m = shocked.find((l) => l.id === "m")!;
    const p = shocked.find((l) => l.id === "p")!;
    expect(m.assetValue.amount).toBeCloseTo(70_000);
    expect(p.assetValue.amount).toBeCloseTo(400_000);
  });

  it("recession pack reduces NW and produces narrative", () => {
    const pack = STRESS_PRESETS.find((s) => s.id === "recession")!;
    const r = runStressTest({
      lines: sampleLines,
      asOf: "2026-08-04",
      cashBook: sampleCash,
      shock: pack,
      monthlyIncome: 5000,
    });
    expect(r.stressed.netWorth.amount).toBeLessThan(r.baseline.netWorth.amount);
    expect(r.narrative.toLowerCase()).toContain("net worth");
    expect(r.incomeGapCashHit).toBeCloseTo(15_000);
  });
});

describe("retirement", () => {
  it("projects accumulation and drawdown", () => {
    const a = defaultRetirementAssumptions(200_000);
    a.currentAge = 40;
    a.targetAge = 60;
    a.monthlyContribution = 1000;
    const r = projectRetirement(a);
    expect(r.yearsToRetirement).toBe(20);
    expect(r.portfolioAtRetirementBase).toBeGreaterThan(200_000);
    expect(r.path.some((p) => p.phase === "drawdown")).toBe(true);
    expect(r.narrative.toLowerCase()).toContain("retire");
  });

  it("drawdown, gap and extra saving stay in real terms (inflation not applied twice)", () => {
    // Zero real return + zero contributions → portfolio is flat at £1m in today's £.
    const base = {
      ...defaultRetirementAssumptions(1_000_000),
      currentAge: 50,
      targetAge: 60,
      monthlyContribution: 0,
      annualSpendToday: 35_000,
      otherIncomeAnnualToday: 0,
      inflationPct: 0.025,
      realReturnCautious: 0,
      realReturnBase: 0,
      realReturnOptimistic: 0,
      yearsInRetirement: 10,
    };
    const r = projectRetirement(base);
    expect(r.portfolioAtRetirementBase).toBe(1_000_000);
    // 4% of £1m = £40k in today's £ vs £35k needed → no shortfall
    expect(r.sustainableSpendFromPortfolioBase).toBe(40_000);
    expect(r.annualGapToday).toBe(-5_000);
    expect(r.extraMonthlyToCloseGap).toBe(0);
    // Ten years of a £35k real draw from £1m with 0% real return → £650k
    const last = r.path.at(-1)!;
    expect(last.phase).toBe("drawdown");
    expect(last.portfolioBase).toBe(650_000);
    expect(r.depletesAtAge).toBeNull();

    // Changing the inflation assumption must not move a real-terms path
    const hot = projectRetirement({ ...base, inflationPct: 0.08 });
    expect(hot.path.map((p) => p.portfolioBase)).toEqual(
      r.path.map((p) => p.portfolioBase),
    );
    expect(hot.annualGapToday).toBe(r.annualGapToday);

    // Shortfall case: need £45k → gap £5k/yr → £125k more capital over 120 months
    const short = projectRetirement({ ...base, annualSpendToday: 45_000 });
    expect(short.annualGapToday).toBe(5_000);
    expect(short.extraMonthlyToCloseGap).toBeCloseTo(125_000 / 120, 2);
  });
});
