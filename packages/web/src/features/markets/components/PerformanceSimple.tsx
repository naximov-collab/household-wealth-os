/**
 * Simpler layout: Performance answers one question — how have we done, and
 * against the index? Three return figures, the index comparison, value over
 * time, then two folds: what drove it, and trades and sales. Value, gain on
 * cost and allocation live on Investments.
 */

import type { ReactNode } from "react";
import type { PerformanceReport } from "@investment-tracker/engine";
import { SectionTabs } from "@/shell/SectionTabs";
import { ContributionBars } from "@/features/markets/components/ContributionBars";
import { SoldHoldingsCard } from "@/features/markets/components/OverviewSnapshotCards";
import { PerformanceMetricStrip } from "@/features/markets/components/PerformanceCards";
import { TradeRecordCards } from "@/features/markets/components/TradeRecordCards";
import { groupContributionsByTicker } from "@/features/markets/lib/groupByTicker";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import type { TradeRecordSummary } from "@/features/markets/lib/tradeRecord";
import { PhoneFold } from "@/shared/PhoneFold";
import { OwnTradesCard } from "@/features/markets/components/OwnTradesCard";
import type { OwnTradesSummary } from "@/features/markets/lib/ownTrades";
import { Card, CardHeader, InfoTip, PageHeader } from "@/shared/ui";
import { formatDate, gbp } from "@/shared/format";

export function PerformanceSimple({
  meta,
  ownerBar,
  report,
  benchmark,
  valueOverTime,
  tradeRecord,
  holdings,
  ownerFilter,
  ownTrades,
}: {
  meta: ReactNode;
  ownerBar: ReactNode;
  report: PerformanceReport;
  benchmark: ReactNode;
  valueOverTime: ReactNode;
  tradeRecord: TradeRecordSummary | null;
  holdings: TaggedHolding[];
  ownerFilter: string;
  ownTrades: { summary: OwnTradesSummary; topThree: number | null; unpriced: string[]; state: "none" | "loading" | "ready" } | null;
}) {
  return (
    <div>
      <PageHeader title="Performance" meta={meta} />
      <SectionTabs section="wealth" />
      {ownerBar}
      <PerformanceMetricStrip report={report} plain />
      {benchmark}
      <div className="mb-5">{valueOverTime}</div>

      <PhoneFold title="What drove it" hint="Gain by company, and cash put in">
        <Card className="mb-5">
          <CardHeader
            title="Gain by company"
            meta="Taken and not yet taken"
            info={<InfoTip term="realised" />}
          />
          <ContributionBars rows={groupContributionsByTicker(report.contributions)} />
          {report.firstCashDate ? (
            <p className="mt-3 text-xs text-[var(--color-muted)]">
              Net cash put in {gbp(report.netExternalCash, 0)} since {formatDate(report.firstCashDate)}.
            </p>
          ) : null}
        </Card>
      </PhoneFold>

      {ownTrades ? (
        <PhoneFold title="Your trades, looking back" hint="What happened after you bought and sold">
          <OwnTradesCard summary={ownTrades.summary} topThree={ownTrades.topThree} unpriced={ownTrades.unpriced} state={ownTrades.state} />
        </PhoneFold>
      ) : null}

      <PhoneFold title="Trades and sales" hint="Round trips, swings, and profit taken">
        <SoldHoldingsCard holdings={holdings} ownerFilter={ownerFilter} />
        <TradeRecordCards record={tradeRecord} />
      </PhoneFold>
    </div>
  );
}
