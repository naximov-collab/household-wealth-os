/** Performance page: headline metric strip + benchmark comparison card. */

import type { PerformanceReport } from "@investment-tracker/engine";
import {
  RETURN_UNAVAILABLE,
  largestFallToPrint,
  returnIsAvailable,
} from "@/features/markets/lib/marketsPerformance";
import {
  BENCHMARK_PRESETS,
  type BenchmarkComparison,
  type BenchmarkId,
} from "@/features/markets/lib/benchmarks";
import {
  Card,
  CardHeader,
  EmptyHint,
  FilterBar,
  FilterPill,
  InfoTip,
  MetricCard,
} from "@/shared/ui";
import { IconCoin } from "@/shared/icons";
import { cn, formatDate, gbp, pct } from "@/shared/format";

/** Percent metric — MetricCard renders numbers as GBP, so format here. */
function PctValue({
  value,
  negative,
}: {
  value: number | null;
  negative?: boolean;
}) {
  return (
    <span
      className={cn(
        "text-[length:var(--text-metric-quiet)] font-semibold tabular tracking-tight",
        negative && "text-[var(--color-negative)]",
      )}
    >
      {value != null ? pct(value) : "—"}
    </span>
  );
}

function toPct(v: number | null | undefined): number | null {
  return v != null ? v * 100 : null;
}

export function PerformanceMetricStrip({
  report,
  plain = false,
}: {
  report: PerformanceReport;
  /** Simpler layout: only the two yearly returns (value and gain live on Investments). */
  plain?: boolean;
}) {
  const available = returnIsAvailable(report);
  const xirrPct = available ? toPct(report.xirrAnnual) : null;
  const twrPct = available ? toPct(report.twrAnnual) : null;
  const dietzPct = available ? toPct(report.modifiedDietzAnnual) : null;
  const simplePct = toPct(report.simpleUnrealisedReturn);
  const ddPct = toPct(largestFallToPrint(report));
  const unavailableValue = (
    <p className="whitespace-normal text-sm font-semibold leading-snug tracking-tight">
      {RETURN_UNAVAILABLE}
    </p>
  );
  return (
    <div
      className={`mb-[var(--space-section)] grid grid-cols-1 gap-[var(--space-card-gap)] ${
        plain ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6"
      }`}
    >
      {plain ? null : (
        <>
          <MetricCard
            weight="hero"
            label="Market value"
            value={report.totalMarketValue}
            iconTone="neutral"
            icon={<IconCoin size={16} />}
            footer={`Gain / loss ${gbp(report.totalUnrealised + report.totalRealized, 0)} in total`}
          />
          <MetricCard
            weight="quiet"
            label="Unrealised gain on cost"
            value={<PctValue value={simplePct} />}
            iconTone={
              simplePct == null ? "neutral" : simplePct >= 0 ? "positive" : "negative"
            }
            info={<InfoTip term="realised" />}
            footer="(market value − cost) ÷ cost"
          />
        </>
      )}
      <MetricCard
        weight={plain ? "hero" : "quiet"}
        label={plain ? "Yearly return on your money" : "XIRR"}
        value={available ? <PctValue value={xirrPct} /> : unavailableValue}
        iconTone="info"
        info={<InfoTip term="xirr" />}
        footer={
          !available
            ? "No transaction history"
            : plain
              ? "Average a year, counting when you paid money in and took it out"
              : "Counts when you added money"
        }
      />
      <MetricCard
        weight="quiet"
        label={plain ? "Yearly return of your picks" : "Time-weighted return"}
        value={available ? <PctValue value={twrPct} /> : unavailableValue}
        iconTone="accent"
        info={<InfoTip term="twr" />}
        footer={
          available
            ? plain
              ? "Average a year, leaving out when cash went in. The one to compare with the index"
              : "Fair to compare with a fund"
            : "No transaction history"
        }
      />
      {plain ? null : (
      <MetricCard
        weight="quiet"
        label="Modified Dietz"
        value={available ? <PctValue value={dietzPct} /> : unavailableValue}
        iconTone="neutral"
        info={
          <InfoTip text="An approximation of the time-weighted return that needs fewer valuation points. Useful when the history is thin." />
        }
        footer={
          available
            ? "Annualised · backup when history is thin"
            : "No transaction history"
        }
      />
      )}
      {/* The worst past drop of the whole book: history, nothing to act on, so the simpler layout leaves it out. */}
      {plain ? null : (
      <MetricCard
        weight="quiet"
        label="Largest fall"
        value={available ? <PctValue value={ddPct} negative /> : unavailableValue}
        iconTone="negative"
        info={<InfoTip term="drawdown" />}
        footer={
          !available
            ? "No transaction history"
            : report.maxDrawdownPeakDate && report.maxDrawdownTroughDate
              ? `${formatDate(report.maxDrawdownPeakDate)} → ${formatDate(report.maxDrawdownTroughDate)}`
              : "High to low"
        }
      />
      )}
    </div>
  );
}

function BenchStat({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <p className="text-xs text-[var(--color-muted)]">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular">
        {value != null ? pct(value) : "—"}
      </p>
    </div>
  );
}

export function BenchmarkCard({
  bench,
  loading,
  benchmarkId,
  onBenchmarkChange,
  twrPct,
  emptyLabel,
}: {
  bench: BenchmarkComparison | null;
  loading: boolean;
  benchmarkId: BenchmarkId;
  onBenchmarkChange: (id: BenchmarkId) => void;
  twrPct: number | null;
  emptyLabel?: string;
}) {
  return (
    <Card className="mb-5">
      <CardHeader
        title="Benchmark"
        meta="What the same deposits would have earned in it"
        info={<InfoTip term="benchmark" />}
      />
      <div role="group" aria-label="Benchmark preset">
        <FilterBar className="mb-3">
          {BENCHMARK_PRESETS.map((p) => (
            <FilterPill
              key={p.id}
              active={benchmarkId === p.id}
              onClick={() => onBenchmarkChange(p.id)}
            >
              {p.short}
            </FilterPill>
          ))}
        </FilterBar>
      </div>
      {bench ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <BenchStat label="Benchmark return" value={toPct(bench.twrAnnual)} />
          <BenchStat label="Your return" value={twrPct} />
          <BenchStat
            label="Gap (you − benchmark)"
            value={toPct(bench.twrAlphaAnnual)}
          />
          <BenchStat label="Benchmark XIRR" value={toPct(bench.xirrAnnual)} />
        </div>
      ) : (
        <EmptyHint>
          {emptyLabel
            ? emptyLabel
            : loading
              ? "Working out the benchmark…"
              : "Pick a benchmark above."}
        </EmptyHint>
      )}
      {bench ? (
        <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
          {bench.preset.note}
          {bench.source === "yahoo"
            ? bench.totalReturn
              ? " With dividends reinvested, priced from your first trade."
              : " Price history loaded; dividends not included."
            : null}
        </p>
      ) : null}
    </Card>
  );
}
