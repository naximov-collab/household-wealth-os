import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { Disclaimer, PageHeader } from "@/shared/ui";
import {
  buildLiveNetWorthLines,
  householdNetWorth,
} from "@/features/home/lib/householdSnapshot";
import {
  bookEffectiveBets,
  employerExposure,
} from "@/features/markets/lib/tradeRecord";
import {
  buildBookRiskSummary,
  type BookRiskSummary,
} from "@/features/markets/lib/bookRisk";
import { buildBookLookthrough } from "@/features/markets/lib/bookLookthrough";
import { RiskExposureCards } from "@/features/markets/components/RiskExposureCards";
import { RiskClusterCards } from "@/features/markets/components/RiskClusterCards";
import { RiskLookthroughCard } from "@/features/markets/components/RiskLookthroughCard";
import {
  buildDemoTape,
  loadTapeBatch,
} from "@/features/markets/lib/tapeStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { currentDate } from "@investment-tracker/core";
import { lookupTicker } from "@investment-tracker/shared";
import type { DailyBar } from "@investment-tracker/engine";

export function RiskPage() {
  const { isDemo } = useAppMode();
  const { snapshot, marketValueOf, openHoldings, filteredHoldings } =
    usePortfolio();
  const {
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
  } = useWealth();
  const { cashLine } = useCashflow();
  const { bankLines } = useBanking();

  const asOf = currentDate();
  const lines = householdNetWorth({
    isDemo,
    lines: buildLiveNetWorthLines({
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
    }),
    asOf,
  }).lines;
  const liquid = lines
    .filter((l) => ["markets", "cashflow", "crypto"].includes(l.moduleId))
    .reduce((s, l) => s + l.assetValue.amount, 0);

  const equitySchemeValue = equityLines.reduce(
    (s, l) => s + Math.max(0, l.assetValue.amount),
    0,
  );
  const bookHoldings =
    filteredHoldings.length > 0 ? filteredHoldings : openHoldings;
  const exposure = useMemo(
    () =>
      employerExposure({
        holdings: bookHoldings,
        marketValueOf,
        equitySchemeValue,
        liquidNetWorth: liquid,
      }),
    [bookHoldings, marketValueOf, equitySchemeValue, liquid],
  );
  const effectiveBets = useMemo(
    () => bookEffectiveBets(bookHoldings, marketValueOf),
    [bookHoldings, marketValueOf],
  );
  const lookthrough = useMemo(
    () =>
      buildBookLookthrough({
        holdings: bookHoldings,
        marketValueOf,
      }),
    [bookHoldings, marketValueOf],
  );

  const [bookRisk, setBookRisk] = useState<BookRiskSummary | null>(null);
  useEffect(() => {
    let cancelled = false;
    const tickers = [
      ...new Set(
        bookHoldings
          .map((h) => lookupTicker(h.stock)?.ticker ?? null)
          .filter((t): t is string => !!t),
      ),
    ].slice(0, 12);
    const bench = "VWRL.L";
    void (async () => {
      const batch = await loadTapeBatch([...tickers, bench], {
        demo: isDemo,
      });
      if (cancelled) return;
      const tapeBySymbol: Record<string, DailyBar[]> = {};
      for (const t of tickers) {
        tapeBySymbol[t] = (batch[t] ?? buildDemoTape(t)).bars;
      }
      const benchSeries = batch[bench] ?? buildDemoTape(bench);
      setBookRisk(
        buildBookRiskSummary({
          holdings: bookHoldings,
          marketValueOf,
          tapeBySymbol,
          benchmarkBars: benchSeries.bars,
          benchmarkSymbol: bench,
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [bookHoldings, marketValueOf, isDemo]);

  return (
    <div>
      <PageHeader
        title="Risk"
        meta={<Disclaimer variant="chip" />}
      />
      <SectionTabs section="wealth" />

      <RiskExposureCards exposure={exposure} effectiveBets={effectiveBets} />

      <RiskLookthroughCard summary={lookthrough} />

      <RiskClusterCards summary={bookRisk} />
    </div>
  );
}
