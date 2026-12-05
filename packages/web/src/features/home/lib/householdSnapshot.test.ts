import { describe, expect, it } from "vitest";
import {
  bankAccountsToNetWorthLines,
  buildDemoBankingBook,
  buildDemoCashflowBook,
  buildDemoCryptoPositions,
  buildDemoEquityGrants,
  buildDemoHouseholdLines,
  buildDemoLiabilities,
  buildDemoPrivateHoldings,
  buildDemoProperties,
  cashToNetWorthLine,
  cryptoPositionsToNetWorthLines,
  equityGrantsToNetWorthLines,
  equityNetWorthValue,
  liabilitiesToNetWorthLines,
  privateHoldingsToNetWorthLines,
  propertiesToNetWorthLines,
  totalCryptoValue,
  totalDebt,
  totalPrivateMark,
  type NetWorthLine,
} from "@investment-tracker/core";
import { buildDemoPortfolioSnapshot } from "@/features/markets/data/demoPortfolio";
import { marketsLinesFromSnapshot } from "@/features/markets/lib/marketsNetWorth";
import { buildMarketsPerformance } from "@/features/markets/lib/marketsPerformance";
import { isOpenHolding } from "@/features/markets/lib/portfolioTypes";
import {
  buildLiveNetWorthLines,
  householdNetWorth,
  todayDebtMixTotal,
} from "@/features/home/lib/householdSnapshot";

function moduleSum(lines: NetWorthLine[], moduleId: string): number {
  return lines
    .filter((l) => l.moduleId === moduleId)
    .reduce((s, l) => s + l.assetValue.amount - l.liabilityValue.amount, 0);
}

function peopleOn(lines: NetWorthLine[], moduleId: string): string[] {
  return lines
    .filter((l) => l.moduleId === moduleId)
    .map((l) => l.person)
    .sort();
}

/** Demo Today and the four linked pages must read the same books. */
function demoTodayAndPages() {
  const asOf = "2026-09-22";
  const snapshot = buildDemoPortfolioSnapshot();
  const marketValueOf = (owner: string, account: string, stock: string) =>
    snapshot.marketValues?.[`${owner}|${account}|${stock}`] ?? null;
  const equity = buildDemoEquityGrants();
  const crypto = buildDemoCryptoPositions();
  const privates = buildDemoPrivateHoldings();
  const cash = cashToNetWorthLine(buildDemoCashflowBook().cashBalance, asOf);

  const liveLines = buildLiveNetWorthLines({
    snapshot,
    marketValueOf,
    propertyLines: propertiesToNetWorthLines(buildDemoProperties(), asOf),
    liabilityLines: liabilitiesToNetWorthLines(buildDemoLiabilities(), asOf),
    equityLines: equityGrantsToNetWorthLines(equity, asOf),
    privateLines: privateHoldingsToNetWorthLines(privates, asOf),
    cryptoLines: cryptoPositionsToNetWorthLines(crypto, asOf),
    cashLines: cash ? [cash] : [],
    bankLines: bankAccountsToNetWorthLines(
      buildDemoBankingBook().accounts,
      asOf,
    ),
    asOf,
  });

  const today = householdNetWorth({ isDemo: true, lines: liveLines, asOf });
  const marketsPage = buildMarketsPerformance({
    snapshot,
    ownerFilter: "ALL",
    marketValueOf,
  });
  const pageMarkets = marketsLinesFromSnapshot(snapshot, marketValueOf, asOf);
  const agreed = buildDemoHouseholdLines();

  return {
    today,
    agreed,
    pageMarkets,
    marketsPage,
    snapshot,
    equity,
    crypto,
    privates,
    asOf,
  };
}

describe("Demo Today matches the pages it links to", () => {
  it("uses the Markets, ShareSave, Crypto, and Private figures those pages already show", () => {
    const {
      today,
      agreed,
      pageMarkets,
      marketsPage,
      snapshot,
      equity,
      crypto,
      privates,
      asOf,
    } = demoTodayAndPages();

    const optionsValue = equity.reduce(
      (s, g) => s + equityNetWorthValue(g, asOf),
      0,
    );
    const openCount = snapshot.holdings.filter(isOpenHolding).length;

    expect(openCount).toBeGreaterThan(0);
    expect(moduleSum(today.lines, "markets")).toBeCloseTo(
      marketsPage.totalMarketValue,
      2,
    );
    expect(moduleSum(today.lines, "markets")).toBeCloseTo(
      moduleSum(pageMarkets, "markets"),
      2,
    );
    expect(peopleOn(today.lines, "markets")).toEqual(
      peopleOn(pageMarkets, "markets"),
    );
    expect(today.lines.filter((l) => l.moduleId === "markets")).toHaveLength(
      pageMarkets.length,
    );

    expect(moduleSum(today.lines, "equity-comp")).toBeCloseTo(optionsValue, 2);
    expect(moduleSum(today.lines, "crypto")).toBeCloseTo(
      totalCryptoValue(crypto),
      2,
    );
    expect(moduleSum(today.lines, "private")).toBeCloseTo(
      totalPrivateMark(privates),
      2,
    );

    expect(moduleSum(today.lines, "property")).toBeCloseTo(
      moduleSum(agreed, "property"),
      2,
    );
    expect(moduleSum(today.lines, "liabilities")).toBeCloseTo(
      -totalDebt(buildDemoLiabilities()),
      2,
    );
    expect(moduleSum(today.lines, "cashflow")).toBeCloseTo(
      moduleSum(agreed, "cashflow"),
      2,
    );
    expect(moduleSum(today.lines, "cashflow")).toBeCloseTo(
      buildDemoCashflowBook().cashBalance,
      2,
    );
  });

});

describe("todayDebtMixTotal", () => {
  it("counts account cards in the debt mix, not only the debts list", () => {
    expect(
      todayDebtMixTotal({ netWorthLiabilities: 140, debtsBookTotal: 100 }),
    ).toBe(140);
  });
});
