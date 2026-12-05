/**
 * The household's figures in one place — net worth lines, allocation, debt mix,
 * monthly cash and area tiles — shared by Today (the answer) and Net worth
 * (the breakdown) so both read the same numbers.
 */

import {
  allocationByModule,
  cashRunwayMonths,
  currentDate,
  currentMonth,
  monthlyEssentials,
  plannedMonthTotals,
  totalDebt,
  weightedApr,
  withLiquidCash,
} from "@investment-tracker/core";
import {
  buildLiveNetWorthLines,
  householdNetWorth,
  todayDebtMixTotal,
} from "@/features/home/lib/householdSnapshot";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useWealth } from "@/features/wealth/WealthContext";

export const RUNWAY_TARGET_MO = 6;

export function useHouseholdPicture() {
  const { isDemo } = useAppMode();
  const { snapshot, loading, marketValueOf } = usePortfolio();
  const {
    properties,
    liabilities,
    equityGrants,
    privateHoldings,
    cryptoPositions,
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
  } = useWealth();
  const { book: savedCashBook, cashLine } = useCashflow();
  const { book: bankBook, bankLines } = useBanking();
  // Runway and alerts read the typed cash figure, or the bank cash buffer when
  // none is typed (as the Calendar does). Net worth still counts banks once,
  // through bankLines.
  const cashBook = withLiquidCash(savedCashBook, bankBook.accounts);

  const asOf = currentDate();
  const liveLines = buildLiveNetWorthLines({
    snapshot,
    marketValueOf,
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
    cashLines: cashLine ? [cashLine] : [],
    bankLines,
    asOf,
  });
  const nw = householdNetWorth({ isDemo, lines: liveLines, asOf });
  const hasMarkets = liveLines.some((l) => l.moduleId === "markets");
  const hasProperty = properties.length > 0;
  const hasDebts = liabilities.length > 0;
  const hasBank = bankBook.accounts.length > 0;
  const hasCashflow =
    savedCashBook.items.length > 0 || savedCashBook.cashBalance > 0 || hasBank;
  const debtsBookTotal = totalDebt(liabilities);
  // This month = the regular run-rate plus dated plans landing this month
  // (salaries and rents are usually entered as dated plans).
  const thisMonth = plannedMonthTotals(cashBook.items, currentMonth());
  const essentials = thisMonth.essentials;
  const incomeMo = thisMonth.income;
  const netMo = thisMonth.net;
  // Runway divides by regular bills only, so a one-off (a tax bill) does not
  // swing it month to month.
  const runwayEssentials = monthlyEssentials(cashBook.items);
  const runway = cashRunwayMonths(cashBook.cashBalance, runwayEssentials);

  const debtSlices = nw.lines
    .filter((l) => l.liabilityValue.amount > 0)
    .map((l) => ({
      moduleId: l.moduleId,
      label: l.label,
      amount: l.liabilityValue.amount,
      weight: 0,
    }));
  const debtSum = debtSlices.reduce((s, d) => s + d.amount, 0);

  const moduleNet = (id: string) =>
    nw.lines
      .filter((l) => l.moduleId === id)
      .reduce((s, l) => s + l.assetValue.amount - l.liabilityValue.amount, 0);
  const bankNet = bankLines.reduce(
    (s, l) => s + l.assetValue.amount - l.liabilityValue.amount,
    0,
  );

  return {
    isDemo,
    loading,
    snapshot,
    asOf,
    liveLines,
    nw,
    alloc: allocationByModule(nw.lines),
    debtAlloc: debtSlices.map((d) => ({
      ...d,
      weight: debtSum > 0 ? d.amount / debtSum : 0,
    })),
    debtMixTotal: todayDebtMixTotal({
      netWorthLiabilities: nw.totalLiabilities.amount,
      debtsBookTotal,
    }),
    wApr: isDemo ? null : weightedApr(liabilities),
    cashBook,
    essentials,
    incomeMo,
    netMo,
    runway,
    runwayEssentials,
    has: {
      markets: hasMarkets,
      property: hasProperty,
      debts: hasDebts,
      bank: hasBank,
      cashflow: hasCashflow,
    },
    /** Which area tiles have data (Demo fills every tile). */
    filled: {
      markets: hasMarkets || isDemo,
      property: hasProperty || isDemo,
      debts: hasDebts || isDemo,
      bank: hasBank || isDemo,
      cashflow: hasCashflow || isDemo,
      equity: equityGrants.length > 0 || isDemo,
      private: privateHoldings.length > 0 || isDemo,
      crypto: cryptoPositions.length > 0 || isDemo,
      tax: true,
      plan: true,
    } as Record<string, boolean>,
    tileAmount: {
      markets: moduleNet("markets"),
      property: moduleNet("property"),
      debts: hasDebts || isDemo ? -Math.abs(debtsBookTotal) : undefined,
      bank: hasBank || isDemo ? bankNet : undefined,
      cashflow: hasCashflow || isDemo ? netMo : undefined,
      equity: moduleNet("equity-comp"),
      private: moduleNet("private"),
      crypto: moduleNet("crypto"),
    } as Record<string, number | undefined>,
  };
}
