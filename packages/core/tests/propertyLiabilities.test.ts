import { describe, expect, it } from "vitest";
import {
  bnplSuggestedInstalment,
  isShortTermDebt,
  liabilitiesToNetWorthLines,
  liabilityKindLabel,
  monzoFlexDefaults,
  monthlyInterest,
  monthsToPayoff,
  totalDebt,
  weightedApr,
} from "../src/liabilities";
import {
  inflateMoney,
  propertyRealTerms,
} from "../src/inflation";
import {
  ownedValue,
  propertiesToNetWorthLines,
  propertyGrossYield,
  propertyLtv,
} from "../src/property";
import {
  mortgageBalanceForProperty,
  reconcilePropertyDebtLinks,
  syncLinksAfterLiabilityUpsert,
  syncLinksAfterPropertyUpsert,
} from "../src/propertyDebtLinks";
import { buildDemoLiabilities, buildDemoProperties } from "../src/demoAssets";
import { sumNetWorth } from "../src/netWorth";

describe("property", () => {
  it("scales owned value by ownership %", () => {
    const p = buildDemoProperties()[0];
    expect(ownedValue({ ...p, ownershipPct: 50 })).toBeCloseTo(
      p.estimatedValue * 0.5,
      0,
    );
  });

  it("computes real-terms property change from CPI series", () => {
    const series = [
      { date: "2020-01", index: 100 },
      { date: "2024-01", index: 120 },
    ];
    const real = propertyRealTerms(
      {
        purchasePrice: 100_000,
        purchaseDate: "2020-06-01",
        estimatedValue: 130_000,
        valueAsOf: "2024-06-01",
      },
      series,
      "2024-06-01",
    );
    expect(real).not.toBeNull();
    expect(real!.purchaseInAsOfGbp).toBe(120_000);
    expect(real!.nominalChange).toBe(30_000);
    expect(real!.realChange).toBe(10_000);
    expect(inflateMoney(100, "2020-01", "2024-01", series)).toBe(120);
  });

  it("computes LTV and yield", () => {
    expect(propertyLtv(200_000, 100_000)).toBeCloseTo(0.5);
    expect(propertyLtv(0, 100)).toBeNull();
    const btl = buildDemoProperties().find((x) => x.kind === "btl")!;
    expect(propertyGrossYield(btl)).toBeGreaterThan(0);
  });

  it("exports net worth asset lines", () => {
    const lines = propertiesToNetWorthLines(buildDemoProperties(), "2026-08-04");
    expect(lines.every((l) => l.moduleId === "property")).toBe(true);
    expect(lines.reduce((s, l) => s + l.assetValue.amount, 0)).toBeGreaterThan(
      0,
    );
  });
});

describe("liabilities", () => {
  it("monthly interest and payoff", () => {
    expect(monthlyInterest(12_000, 12)).toBeCloseTo(120);
    expect(monthsToPayoff(1000, 0, 100)).toBe(10);
    expect(monthsToPayoff(1000, 20, 5)).toBeNull();
  });

  it("exports liability lines and totals", () => {
    const debts = buildDemoLiabilities();
    const lines = liabilitiesToNetWorthLines(debts, "2026-08-04");
    expect(lines.every((l) => l.moduleId === "liabilities")).toBe(true);
    expect(totalDebt(debts)).toBeCloseTo(
      lines.reduce((s, l) => s + l.liabilityValue.amount, 0),
    );
    expect(weightedApr(debts)).not.toBeNull();
  });

  it("supports Monzo Flex BNPL defaults and instalment hint", () => {
    expect(isShortTermDebt("bnpl")).toBe(true);
    expect(liabilityKindLabel("bnpl")).toMatch(/BNPL/i);
    const flex = monzoFlexDefaults("alex");
    expect(flex.kind).toBe("bnpl");
    expect(flex.aprPct).toBe(0);
    expect(flex.termMonths).toBe(3);
    expect(
      bnplSuggestedInstalment({
        kind: "bnpl",
        balance: 300,
        termMonths: 3,
        aprPct: 0,
      }),
    ).toBe(100);
    const demo = buildDemoLiabilities().find((d) => d.kind === "bnpl");
    expect(demo?.label).toMatch(/Monzo Flex/i);
  });
});

describe("combined net worth", () => {
  it("property minus debts is positive for demo assets", () => {
    const asOf = "2026-08-04";
    const lines = [
      ...propertiesToNetWorthLines(buildDemoProperties(), asOf),
      ...liabilitiesToNetWorthLines(buildDemoLiabilities(), asOf),
    ];
    const snap = sumNetWorth(lines, asOf);
    expect(snap.netWorth.amount).toBeGreaterThan(0);
    expect(snap.totalLiabilities.amount).toBeGreaterThan(0);
  });
});

describe("property ↔ mortgage links", () => {
  it("linking from debt side sets property.linkedLiabilityId", () => {
    const props = buildDemoProperties().map((p) => ({
      ...p,
      linkedLiabilityId: undefined,
    }));
    const debts = buildDemoLiabilities().map((l) => ({
      ...l,
      linkedPropertyId: undefined,
    }));
    const home = props[0];
    const mtg = { ...debts[0], linkedPropertyId: home.id, kind: "mortgage" as const };

    const synced = syncLinksAfterLiabilityUpsert(mtg, props, debts);
    const linkedProp = synced.properties.find((p) => p.id === home.id)!;
    expect(linkedProp.linkedLiabilityId).toBe(mtg.id);
    expect(
      synced.liabilities.find((l) => l.id === mtg.id)!.linkedPropertyId,
    ).toBe(home.id);
    expect(mortgageBalanceForProperty(linkedProp, synced.liabilities)).toBe(
      mtg.balance,
    );
  });

  it("linking from property side sets liability.linkedPropertyId", () => {
    const props = buildDemoProperties().map((p) => ({
      ...p,
      linkedLiabilityId: undefined,
    }));
    const debts = buildDemoLiabilities().map((l) => ({
      ...l,
      linkedPropertyId: undefined,
    }));
    const home = { ...props[0], linkedLiabilityId: debts[0].id };

    const synced = syncLinksAfterPropertyUpsert(home, props, debts);
    expect(
      synced.liabilities.find((l) => l.id === debts[0].id)!.linkedPropertyId,
    ).toBe(home.id);
  });

  it("reconcile heals debt-only links (legacy Debts-page saves)", () => {
    const props = buildDemoProperties().map((p) => ({
      ...p,
      linkedLiabilityId: undefined,
    }));
    const debts = buildDemoLiabilities().map((l, i) =>
      i === 0
        ? { ...l, linkedPropertyId: props[0].id }
        : { ...l, linkedPropertyId: undefined },
    );
    const { properties, liabilities, changed } = reconcilePropertyDebtLinks(
      props,
      debts,
    );
    expect(changed).toBe(true);
    expect(properties[0].linkedLiabilityId).toBe(debts[0].id);
    expect(liabilities[0].linkedPropertyId).toBe(props[0].id);
    // Balance visible even if only reverse was set before heal
    expect(
      mortgageBalanceForProperty(
        { ...props[0], linkedLiabilityId: undefined },
        debts,
      ),
    ).toBe(debts[0].balance);
  });
});
