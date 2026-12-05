import { describe, expect, it } from "vitest";
import { buildCoachBriefing, buildHouseholdAlerts } from "../src/alerts";
import type { CashflowBook } from "../src/cashflow";
import type { EquityGrant } from "../src/equityComp";

const thinCash: CashflowBook = {
  cashBalance: 2_000,
  emergencyMonthsTarget: 3,
  items: [
    {
      id: "b",
      label: "Bills",
      kind: "bill",
      amount: 2_000,
      cadence: "monthly",
      person: "joint",
    },
  ],
};

const grantSoon: EquityGrant = {
  id: "g1",
  label: "Sharesave 2023",
  scheme: "sharesave",
  person: "alex",
  startDate: "2023-11-01",
  maturityDate: "2026-09-01",
  optionPrice: 2,
  shareMark: 3,
  quantity: 1000,
  status: "saving",
};

describe("buildHouseholdAlerts", () => {
  it("flags low runway and soon vest", () => {
    const alerts = buildHouseholdAlerts({
      asOf: "2026-08-04",
      cashBook: thinCash,
      equityGrants: [grantSoon],
    });
    expect(alerts.some((a) => a.id === "cash-runway-low")).toBe(true);
    expect(alerts.some((a) => a.id.startsWith("vest-"))).toBe(true);
    expect(alerts.some((a) => a.id === "pad-holds")).toBe(false);
  });

  it("flags employer concentration above 15%", () => {
    const alerts = buildHouseholdAlerts({
      asOf: "2026-09-03",
      employerConcentrationPct: 0.22,
    });
    expect(alerts.some((a) => a.id === "employer-concentration")).toBe(true);
  });
});

describe("buildCoachBriefing", () => {
  it("returns actionable insights", () => {
    const insights = buildCoachBriefing({
      alerts: [
        {
          id: "x",
          severity: "high",
          title: "Test",
          body: "Body",
          href: "/cashflow",
        },
      ],
      netWorth: 100_000,
      cashRunwayMonths: 2,
      marketsOpenLines: 5,
      hasProperty: false,
      hasDebts: true,
    });
    expect(insights.length).toBeGreaterThan(3);
    expect(insights.some((i) => i.tone === "caution")).toBe(true);
  });
});
