import { describe, expect, it } from "vitest";
import { buildDemoPortfolioSnapshot } from "@/features/markets/data/demoPortfolio";
import {
  DEMO_SCOUT_BRIEF,
  buildRetirementBriefView,
  collectBriefHoldings,
} from "@/features/markets/lib/scoutBrief";

describe("retirement brief view", () => {
  const snapshot = buildDemoPortfolioSnapshot();
  const holdings = collectBriefHoldings({
    holdings: snapshot.holdings,
    marketValueOf: (_owner, _account, stock) => {
      const key = Object.keys(snapshot.marketValues).find((k) => k.endsWith(`|${stock}`));
      return key ? snapshot.marketValues[key]! : null;
    },
  });

  const view = buildRetirementBriefView({
    brief: DEMO_SCOUT_BRIEF,
    holdings,
    incomeTargetPct: 0.3,
    monthlyDeployGbp: 5000,
    minHoldDays: 30,
    asOf: "2026-09-24",
  });

  it("leads with a split that still has room for income", () => {
    expect(view.splitText).toMatch(/Income is/);
    expect(view.splitText).toMatch(/30% income and 70% growth/);
    expect(view.splitText).toMatch(/£5,000/);
    const income = holdings.find((h) => h.symbol === "ULVR.L")!;
    const growth = holdings
      .filter((h) =>
        ["TSLA", "ASML", "ADBE", "BIDU", "SMCI", "MSTR", "QUBT", "COIN", "TTWO", "UI"].includes(
          h.symbol,
        ),
      )
      .reduce((sum, h) => sum + h.valueGbp, 0);
    expect(income.valueGbp).toBeGreaterThan(0);
    expect(growth).toBeGreaterThan(income.valueGbp);
  });

  it("keeps SpaceX out and lists the other equity names", () => {
    const symbols = view.holdings.map((h) => h.symbol);
    expect(symbols).not.toContain("SPCX");
    expect(symbols).toContain("ULVR.L");
    expect(symbols).toContain("ASML");
    expect(symbols).toContain("HBR.L");
  });

  it("marks an old rich lot as sell-to-rebuy and a young lot as locked", () => {
    const ulvr = view.holdings.find((h) => h.symbol === "ULVR.L");
    const bmbl = view.holdings.find((h) => h.symbol === "BMBL");
    expect(ulvr?.action).toBe("rebuy");
    expect(ulvr?.sentence).toMatch(/Sell to rebuy below/);
    expect(bmbl?.action).toBe("locked");
    expect(bmbl?.sentence).toMatch(/Locked until/);
  });

  it("shows study names and does not invent a list when the note says the check failed", () => {
    expect(view.income.map((r) => r.symbol)).toEqual(["ITX.MC"]);
    expect(view.growth.map((r) => r.symbol)).toContain("NOVO-B.CO");
    const closed = buildRetirementBriefView({
      brief: {
        ...DEMO_SCOUT_BRIEF,
        gates: { income: false, growth: false, rebuy: false, exit: false },
        income: [],
        growth: [],
        incomeNote: "The 12-month income check has not cleared, so this list stays empty.",
        growthNote: "The 12-month growth check has not cleared, so this list stays empty.",
      },
      holdings,
      incomeTargetPct: 0.3,
      monthlyDeployGbp: 5000,
      minHoldDays: 30,
      asOf: "2026-09-24",
    });
    expect(closed.income).toEqual([]);
    expect(closed.incomeEmpty).toMatch(/has not cleared/);
    expect(closed.holdings.find((h) => h.symbol === "ULVR.L")?.action).toBe("hold");
    expect(closed.holdings.find((h) => h.symbol === "ULVR.L")?.sentence).toMatch(/not a reason to leave/);
  });
});
