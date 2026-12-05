import { describe, expect, it } from "vitest";
import {
  allocationByModule,
  buildDemoLiabilities,
  buildDemoNetWorthSnapshot,
  gbp,
  sumNetWorth,
  totalDebt,
  type NetWorthLine,
} from "../src/index";

describe("sumNetWorth", () => {
  it("subtracts liabilities from assets", () => {
    const lines: NetWorthLine[] = [
      {
        id: "a",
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
        id: "b",
        moduleId: "liabilities",
        label: "Mortgage",
        person: "joint",
        assetValue: gbp(0),
        liabilityValue: gbp(40_000),
        liquidity: "locked",
        asOf: "2026-08-04",
        confidence: "high",
      },
    ];
    const snap = sumNetWorth(lines, "2026-08-04");
    expect(snap.totalAssets.amount).toBe(100_000);
    expect(snap.totalLiabilities.amount).toBe(40_000);
    expect(snap.netWorth.amount).toBe(60_000);
  });
});

describe("buildDemoNetWorthSnapshot", () => {
  it("produces positive household net worth with assets and debts", () => {
    const snap = buildDemoNetWorthSnapshot();
    expect(snap.lines.length).toBeGreaterThan(8);
    expect(snap.totalAssets.amount).toBeGreaterThan(snap.totalLiabilities.amount);
    expect(snap.netWorth.amount).toBeGreaterThan(0);
    expect(snap.totalAssets.currency).toBe("GBP");
  });

  it("includes the same buy-now-pay-later line Debts lists", () => {
    const debts = buildDemoLiabilities();
    const snap = buildDemoNetWorthSnapshot();
    const liabilityLines = snap.lines.filter((l) => l.moduleId === "liabilities");
    expect(
      liabilityLines
        .map((l) => [l.label, l.liabilityValue.amount] as const)
        .sort((a, b) => a[0].localeCompare(b[0])),
    ).toEqual(
      debts
        .map((d) => [d.label, d.balance] as const)
        .sort((a, b) => a[0].localeCompare(b[0])),
    );
    expect(snap.totalLiabilities.amount).toBe(totalDebt(debts));
    expect(debts.some((d) => d.kind === "bnpl")).toBe(true);
  });

  it("includes markets, property, private, crypto, and liabilities", () => {
    const modules = new Set(buildDemoNetWorthSnapshot().lines.map((l) => l.moduleId));
    for (const m of ["markets", "property", "private", "crypto", "liabilities", "equity-comp"] as const) {
      expect(modules.has(m)).toBe(true);
    }
  });
});

describe("allocationByModule", () => {
  it("weights asset modules only", () => {
    const snap = buildDemoNetWorthSnapshot();
    const alloc = allocationByModule(snap.lines);
    expect(alloc.length).toBeGreaterThan(0);
    const weightSum = alloc.reduce((s, a) => s + a.weight, 0);
    expect(weightSum).toBeCloseTo(1, 5);
    expect(alloc.some((a) => a.moduleId === "liabilities")).toBe(false);
  });
});
