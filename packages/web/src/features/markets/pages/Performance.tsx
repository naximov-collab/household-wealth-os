import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Cashflow, PerformanceReport, PortfolioEvent } from "@investment-tracker/engine";
import { buildEvents } from "@investment-tracker/engine";
import { EquityCurveChart } from "@/features/markets/components/EquityCurveChart";
import { BenchmarkCard } from "@/features/markets/components/PerformanceCards";
import { PerformanceSimple } from "@/features/markets/components/PerformanceSimple";
import { CHART_COLOR } from "@/shared/chartTokens";
import {
  compareToBenchmark,
  type BenchmarkComparison,
  type BenchmarkId,
} from "@/features/markets/lib/benchmarks";
import { groupContributionsByTicker as mergeContribByTicker } from "@/features/markets/lib/groupByTicker";
import {
  RETURN_UNAVAILABLE,
  buildMarketsCashflows,
  buildMarketsPerformance,
  collectOwnerTransactions,
  returnIsAvailable,
} from "@/features/markets/lib/marketsPerformance";
import { usePerformancePrices } from "@/features/markets/lib/performancePrices";
import { summariseOwnTrades, topThreeShare, tradeOutcomes } from "@/features/markets/lib/ownTrades";
import { buildTradeRecord } from "@/features/markets/lib/tradeRecord";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { OwnerFilterBar } from "@/shared/OwnerFilterBar";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  EmptyState,
  InfoTip,
  PageHeader,
} from "@/shared/ui";
import { PageLoader } from "@/shared/motion";
import { formatDate } from "@/shared/format";

function valuationLabel(report: Pick<PerformanceReport, "valuationMethod" | "pricedFromHistory">): string {
  const m = report.valuationMethod;
  const share = report.pricedFromHistory;
  if (m === "historical") return "every value from that day's real close";
  if (m === "mark_to_today") return "today’s prices";
  if (m === "mixed") {
    return share != null
      ? `${Math.round(share * 100)}% of values from that day's real close, the rest from today's or the trade price`
      : "mixed historical and fallback prices";
  }
  return "cost only — refresh prices for a truer curve";
}

export function PerformancePage() {
  const { isDemo } = useAppMode();
  const {
    snapshot,
    loading,
    marketValueOf,
    gbpPriceOf,
    ownerFilter,
    setOwnerFilter,
    getHoldingOverride,
  } = usePortfolio();

  const [benchmarkId, setBenchmarkId] = useState<BenchmarkId>("equity7");
  const [bench, setBench] = useState<BenchmarkComparison | null>(null);
  const [benchLoading, setBenchLoading] = useState(false);
  // Daily tape for open holdings, ten years of weekly history for every share ever traded.
  const { stockToMeta, tapeBySymbol, longHistory } = usePerformancePrices({ snapshot, getHoldingOverride, isDemo });

  const report: PerformanceReport | null = useMemo(() => {
    if (!snapshot) return null;
    return buildMarketsPerformance({
      snapshot,
      ownerFilter,
      marketValueOf,
      tapeBySymbol: Object.keys(tapeBySymbol).length > 0 ? tapeBySymbol : undefined,
      fx: snapshot.fx,
      stockToMeta,
    });
  }, [snapshot, ownerFilter, marketValueOf, tapeBySymbol, stockToMeta]);

  const events: PortfolioEvent[] = useMemo(() => {
    const owners = ownerFilter === "ALL" ? ("ALL" as const) : [ownerFilter];
    return buildEvents(collectOwnerTransactions(owners));
  }, [ownerFilter]);

  // Looking back at your own trades: from the same long price history.
  const ownTrades = useMemo(() => {
    const { outcomes, unpriced } = tradeOutcomes(events, stockToMeta, longHistory);
    const gains = report ? mergeContribByTicker(report.contributions).map((r) => r.totalContribution) : [];
    const trades = events.filter((e) => e.kind === "BUY" || e.kind === "SELL").length;
    return {
      summary: summariseOwnTrades(outcomes),
      topThree: topThreeShare(gains),
      unpriced,
      state: trades === 0 ? ("none" as const) : Object.keys(longHistory).length === 0 ? ("loading" as const) : ("ready" as const),
    };
  }, [events, stockToMeta, longHistory, report]);

  const tradeRecord = useMemo(() => {
    const todayPriceByStock: Record<string, number | null> = {};
    if (snapshot) {
      for (const h of snapshot.holdings) {
        const px = gbpPriceOf(h.owner, h.account, h.stock);
        if (px == null || !(px > 0)) continue;
        const prev = todayPriceByStock[h.stock];
        if (prev == null) todayPriceByStock[h.stock] = px;
      }
    }
    return buildTradeRecord(events, todayPriceByStock);
  }, [events, snapshot, gbpPriceOf]);

  const cashflows: Cashflow[] | null = useMemo(() => {
    if (!report || !snapshot || !returnIsAvailable(report)) return null;
    return buildMarketsCashflows({
      snapshot,
      ownerFilter,
      marketValueOf,
    });
  }, [report, snapshot, ownerFilter, marketValueOf]);

  useEffect(() => {
    if (!report || !cashflows) {
      setBench(null);
      return;
    }
    let cancelled = false;
    setBenchLoading(true);
    void compareToBenchmark({
      presetId: benchmarkId,
      cashflows,
      asOf: report.asOf,
      portfolioTwrAnnual: report.twrAnnual,
    }).then((c) => {
      if (!cancelled) {
        setBench(c);
        setBenchLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [report, cashflows, benchmarkId]);

  if (loading && !isDemo) {
    return <PageLoader label="Loading performance" variant="drive" />;
  }

  if (!report) {
    return (
      <div>
        <PageHeader
          title="Performance"
          subtitle="How the open book has done against a global tracker."
        />
        <SectionTabs section="wealth" />
        <EmptyState
          title="No returns to show yet"
          description="Import a Hargreaves Lansdown export on Capture, or switch to Demo in Settings, to see returns, the value curve, and what drove them."
          action={
            <div className="flex flex-wrap gap-2">
              <Link to="/capture">
                <Button>Import the export</Button>
              </Link>
              <Link to="/settings">
                <Button variant="secondary">Open Settings</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const twrPct = report.twrAnnual != null ? report.twrAnnual * 100 : null;

  const equitySeries = [
    {
      id: "portfolio",
      label: "Portfolio",
      color: CHART_COLOR.actual,
      points: report.equityCurve.map((p) => ({
        date: p.date,
        value: p.marketValue,
      })),
    },
    ...(bench
      ? [
          {
            id: "bench",
            label: bench.preset.short,
            color: CHART_COLOR.compare,
            dashed: true,
            points: bench.curve.map((p) => ({
              date: p.date,
              value: p.marketValue,
            })),
          },
        ]
      : []),
  ];

  const headerMeta = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Disclaimer variant="chip" />
      <Chip>
        As of {formatDate(report.asOf)} ·{" "}
        {returnIsAvailable(report)
          ? valuationLabel(report)
          : RETURN_UNAVAILABLE}
      </Chip>
    </span>
  );
  const ownerBar = (
    <>
      {!isDemo && snapshot ? (
        <OwnerFilterBar
          value={ownerFilter}
          onChange={setOwnerFilter}
          sources={snapshot.sources}
        />
      ) : null}
    </>
  );
  const valueOverTime = (
    <Card>
      <CardHeader
        title="Value over time"
        meta={
          benchLoading
            ? "Loading benchmark…"
            : bench
              ? `vs ${bench.preset.short}`
              : "Portfolio only"
        }
        info={
          <InfoTip text="The portfolio’s value on each date, next to what the same deposits would be worth in the benchmark." />
        }
      />
      <EquityCurveChart series={equitySeries} />
      <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
        {!returnIsAvailable(report) ? (
          <>{RETURN_UNAVAILABLE}. These holdings have no transaction history.</>
        ) : report.valuationMethod === "historical" ? (
          <>
            Intermediate points use <strong>each day&apos;s close</strong> from
            the synced price history where available. The last point is live market
            value.
          </>
        ) : (
          <>
            Where Hargreaves Lansdown gives no price history, past points use{" "}
            <strong>today&apos;s prices</strong> on the quantities you held then
            — good for shape and drawdown, not an exact historical value. The
            last point is live market value.
          </>
        )}
      </p>
    </Card>
  );
  const benchmarkCard = (
  <BenchmarkCard
    bench={bench}
    loading={benchLoading}
    benchmarkId={benchmarkId}
    onBenchmarkChange={setBenchmarkId}
    twrPct={twrPct}
    emptyLabel={
      returnIsAvailable(report) ? undefined : RETURN_UNAVAILABLE
    }
  />
  );

  return (
      <PerformanceSimple
        meta={headerMeta}
        ownerBar={ownerBar}
        report={report}
        benchmark={benchmarkCard}
        valueOverTime={valueOverTime}
        tradeRecord={tradeRecord}
        holdings={snapshot?.holdings ?? []}
        ownerFilter={ownerFilter}
        ownTrades={ownTrades}
      />
  );
}
