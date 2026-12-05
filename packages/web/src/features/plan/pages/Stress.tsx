import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  STRESS_PRESETS,
  monthlyIncome,
  runStressTest,
  withLiquidCash,
  type StressShock,
  currentDate,
} from "@investment-tracker/core";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  FilterBar,
  FilterPill,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
  StatDelta,
} from "@/shared/ui";
import { IconTrend } from "@/shared/icons";
import { gbp } from "@/shared/format";
import {
  buildLiveNetWorthLines,
  householdNetWorth,
} from "@/features/home/lib/householdSnapshot";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useWealth } from "@/features/wealth/WealthContext";

export function StressPage() {
  const { isDemo } = useAppMode();
  const { snapshot, marketValueOf, loading } = usePortfolio();
  const {
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
  } = useWealth();
  const { book: savedBook, cashLine } = useCashflow();
  const { book: bankBook, bankLines } = useBanking();
  // Typed cash, or the bank cash buffer when none is typed — as on Today.
  const book = useMemo(
    () => withLiquidCash(savedBook, bankBook.accounts),
    [savedBook, bankBook.accounts],
  );
  const [selectedId, setSelectedId] = useState("recession");

  const asOf = currentDate();
  const lines = useMemo(() => {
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
    return householdNetWorth({ isDemo, lines: liveLines, asOf }).lines;
  }, [
    isDemo,
    snapshot,
    marketValueOf,
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
    cashLine,
    bankLines,
    asOf,
  ]);

  const shock: StressShock =
    STRESS_PRESETS.find((s) => s.id === selectedId) ?? STRESS_PRESETS[0];

  const result = useMemo(
    () =>
      runStressTest({
        lines,
        asOf,
        cashBook: book,
        shock,
        monthlyIncome: monthlyIncome(book.items),
      }),
    [lines, asOf, book, shock],
  );

  if (loading && !isDemo) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-48 rounded bg-[var(--color-surface-muted)]" />
        <div className="h-40 rounded-[14px] bg-[var(--color-surface-muted)]" />
      </div>
    );
  }

  const baseNw = result.baseline.netWorth.amount;
  const stressNw = result.stressed.netWorth.amount;
  const maxAbs = Math.max(Math.abs(baseNw), Math.abs(stressNw), 1);

  return (
    <div>
      <PageHeader
        title="Stress test"
        subtitle="How much room the household has if markets, house prices, rates, or income turn."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            {isDemo ? <Chip tone="warn">Demo</Chip> : <Chip tone="accent">Live</Chip>}
            <Disclaimer variant="chip" />
          </div>
        }
        actions={
          <Link to="/plan/retirement">
            <Button variant="secondary" size="sm">
              Open Retirement
            </Button>
          </Link>
        }
      />

      <Card className="mb-5">
        <CardHeader
          title="Scenario"
          meta="Pick a shock to apply to today's figures"
          info={<InfoTip term="stressTest" />}
        />
        <FilterBar className="flex-wrap">
          {STRESS_PRESETS.map((s) => (
            <FilterPill
              key={s.id}
              active={selectedId === s.id}
              onClick={() => setSelectedId(s.id)}
            >
              {s.label}
            </FilterPill>
          ))}
        </FilterBar>
        {shock.description ? (
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            {shock.description}
          </p>
        ) : null}
      </Card>

      <MetricStrip className="mb-[var(--space-section)]">
        <MetricCard
          weight="hero"
          label="Change"
          value={
            <Money
              value={result.nwDelta}
              size="lg"
              signed
              className="text-[length:var(--text-metric-lead)] font-bold leading-none tracking-[-0.035em] sm:text-[length:var(--text-hero)]"
            />
          }
          delta={
            result.nwDeltaPct != null ? (
              <StatDelta value={result.nwDeltaPct * 100} format="percent" />
            ) : undefined
          }
          iconTone={result.nwDelta < 0 ? "negative" : "positive"}
          tone={result.nwDelta < 0 ? "negative" : "positive"}
          icon={<IconTrend size={16} />}
        />
        <MetricCard
          weight="quiet"
          label="Net worth today"
          value={baseNw}
          info={<InfoTip term="netWorth" />}
          iconTone="neutral"
        />
        <MetricCard
          weight="quiet"
          label="After shock"
          value={stressNw}
          iconTone="warn"
          tone="warn"
        />
        <MetricCard
          weight="quiet"
          label="Cash runway"
          info={<InfoTip term="runway" />}
          value={`${result.runwayMonthsBefore.toFixed(1)} → ${result.runwayMonthsAfter.toFixed(1)} months`}
          footer="Before → after the shock"
          iconTone="info"
        />
      </MetricStrip>

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Net worth, before and after" meta="Bars share one scale" />
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-xs text-[var(--color-muted)]">Today</p>
              <div className="h-8 overflow-hidden rounded-lg bg-[var(--color-surface-muted)]">
                <div
                  className="flex h-full items-center rounded-lg bg-[var(--color-accent)] px-2 text-xs font-semibold text-[var(--color-on-strong)]"
                  style={{
                    width: `${Math.max(8, (Math.abs(baseNw) / maxAbs) * 100)}%`,
                  }}
                >
                  {gbp(baseNw, 0)}
                </div>
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs text-[var(--color-muted)]">After shock</p>
              <div className="h-8 overflow-hidden rounded-lg bg-[var(--color-surface-muted)]">
                <div
                  className="flex h-full items-center rounded-lg bg-[var(--color-negative)] px-2 text-xs font-semibold text-[var(--color-on-strong)]"
                  style={{
                    width: `${Math.max(8, (Math.abs(stressNw) / maxAbs) * 100)}%`,
                  }}
                >
                  {gbp(stressNw, 0)}
                </div>
              </div>
            </div>
          </div>
          {result.recoveryYearsAt5pct != null ? (
            <p className="mt-4 text-sm text-[var(--color-muted)]">
              At about 5% real growth a year it would take{" "}
              <strong>{result.recoveryYearsAt5pct.toFixed(1)} years</strong> to
              recover the drop.
            </p>
          ) : null}
        </Card>
        <Card>
          <CardHeader title="What it means" meta={shock.label} />
          <p className="text-sm leading-relaxed">{result.narrative}</p>
          <dl className="mt-4 space-y-2 text-sm">
            {result.extraDebtServiceMonthly > 0 ? (
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-muted)]">
                  Extra debt payments /mo
                </dt>
                <dd className="font-medium tabular">
                  {gbp(result.extraDebtServiceMonthly, 0)}
                </dd>
              </div>
            ) : null}
            {result.incomeGapCashHit > 0 ? (
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-muted)]">Cash used to cover lost income</dt>
                <dd className="font-medium tabular">
                  {gbp(result.incomeGapCashHit, 0)}
                </dd>
              </div>
            ) : null}
          </dl>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Each line after the shock"
          meta="Debts stay the same · a rate rise shows up in payments, not balances"
        />
        <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
          {result.stressed.lines.map((line) => {
            const base = result.baseline.lines.find((l) => l.id === line.id);
            const isDebt = line.liabilityValue.amount > 0;
            const v = isDebt
              ? -line.liabilityValue.amount
              : line.assetValue.amount;
            const bv = base
              ? isDebt
                ? -base.liabilityValue.amount
                : base.assetValue.amount
              : v;
            const changed = !isDebt && Math.abs(v - bv) > 1;
            return (
              <li
                key={line.id}
                className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2"
              >
                <span className="min-w-0 truncate">
                  {line.label}
                  {changed ? (
                    <span className="ml-1 text-[11px] text-[var(--color-warn)]">
                      was {gbp(bv, 0)}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`shrink-0 tabular font-medium ${
                    isDebt ? "text-[var(--color-negative)]" : ""
                  }`}
                >
                  {gbp(v, 0)}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
