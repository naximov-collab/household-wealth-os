import { describe, expect, it } from "vitest";
import {
  emptyInvestmentPolicy,
  normalizeInvestmentPolicy,
  normalizeScoutListCap,
  SCOUT_LIST_CAP,
  SCOUT_LIST_CAP_MAX,
  routeMonthlyDeployment,
} from "../src/policy";

describe("investment policy", () => {
  it("defaults min hold to 30 days and deploy to £5,000", () => {
    const p = emptyInvestmentPolicy("2026-09-03T00:00:00.000Z");
    expect(p.minHoldDays).toBe(30);
    expect(p.monthlyDeployGbp).toBe(5_000);
    expect(p.incomeTargetPct).toBe(0.3);
    expect(p.clearanceValidityHours).toBe(48);
  });

  it("normalizes junk into defaults", () => {
    const p = normalizeInvestmentPolicy({
      monthlyDeployGbp: -10,
      minHoldDays: "nope",
    });
    expect(p?.monthlyDeployGbp).toBe(5_000);
    expect(p?.minHoldDays).toBe(30);
    expect(p?.incomeTargetPct).toBe(0.3);
    expect(normalizeInvestmentPolicy({ incomeTargetPct: 0.45 })?.incomeTargetPct).toBe(
      0.45,
    );
    expect(normalizeInvestmentPolicy({ incomeTargetPct: 0.99 })?.incomeTargetPct).toBe(
      0.3,
    );
  });

  it("routes evenly into ISAs then SIPPs", () => {
    const plan = routeMonthlyDeployment(emptyInvestmentPolicy(), [
      { personId: "Alex", subscribedGbp: 0 },
      { personId: "Sam", subscribedGbp: 0 },
    ]);
    const isa = plan.slices.filter((s) => s.wrapper === "ISA");
    const sipp = plan.slices.filter((s) => s.wrapper === "SIPP");
    expect(isa).toHaveLength(2);
    // Even path caps ~£3,333/person/month — £5k fills first ISA cap then rest of second.
    expect(isa[0]!.amountGbp).toBeCloseTo(3_333.33, 1);
    expect(isa[1]!.amountGbp).toBeCloseTo(1_666.67, 1);
    expect(sipp.reduce((s, x) => s + x.amountGbp, 0)).toBeCloseTo(0, 0);
    expect(plan.slices.reduce((s, x) => s + x.amountGbp, 0)).toBeCloseTo(
      5_000,
      0,
    );
  });

  it("lifts a saved shortlist of 8 to 24 and clamps above 40", () => {
    expect(emptyInvestmentPolicy().scoutCandidateCap).toBe(SCOUT_LIST_CAP);
    expect(normalizeScoutListCap(8)).toBe(24);
    expect(normalizeInvestmentPolicy({ scoutCandidateCap: 8 })?.scoutCandidateCap).toBe(
      24,
    );
    expect(normalizeScoutListCap(12)).toBe(12);
    expect(normalizeInvestmentPolicy({ scoutCandidateCap: 12 })?.scoutCandidateCap).toBe(
      12,
    );
    expect(normalizeScoutListCap(41)).toBe(SCOUT_LIST_CAP_MAX);
    expect(normalizeScoutListCap(100)).toBe(40);
    expect(normalizeScoutListCap(0)).toBe(24);
    expect(normalizeScoutListCap(Number.NaN)).toBe(24);
  });

  it("sends everything to SIPPs when ISAs are full", () => {
    const plan = routeMonthlyDeployment(emptyInvestmentPolicy(), [
      { personId: "Alex", subscribedGbp: 20_000 },
      { personId: "Sam", subscribedGbp: 20_000 },
    ]);
    expect(plan.isasFull).toBe(true);
    expect(plan.slices.every((s) => s.wrapper === "SIPP")).toBe(true);
    expect(plan.slices.reduce((s, x) => s + x.amountGbp, 0)).toBeCloseTo(
      5_000,
      1,
    );
  });
});
