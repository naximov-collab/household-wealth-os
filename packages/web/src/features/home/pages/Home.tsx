import { Link } from "react-router-dom";
import {
  Card,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
  ProgressBar,
} from "@/shared/ui";
import { PageLoader, Stagger } from "@/shared/motion";
import { formatDate, gbp } from "@/shared/format";
import { IconChart } from "@/shared/icons";
import {
  RUNWAY_TARGET_MO,
  useHouseholdPicture,
} from "@/features/home/lib/useHouseholdPicture";
import { useNeedsYou } from "@/features/home/lib/useNeedsYou";
import { NeedsYouCard } from "@/features/home/components/NeedsYouCard";
import { PhoneHeadlineStrip } from "@/features/home/components/PhoneHeadlineStrip";
import { DecisionBoardCard } from "@/features/markets/components/DecisionBoardCard";

/**
 * Today answers one question: is the household OK, and does anything need us?
 * Allocation, debt mix, largest lines and the area tiles live on Net worth.
 */
export function HomePage() {
  const p = useHouseholdPicture();
  const needs = useNeedsYou();

  if (p.loading && !p.isDemo) {
    return <PageLoader label="Loading household data" variant="drive" />;
  }

  const { isDemo, nw, asOf, cashBook, essentials, incomeMo, netMo, runway } = p;

  const runwayTone =
    runway >= RUNWAY_TARGET_MO ? "positive" : runway >= 3 ? "warn" : "negative";

  const nextSteps = [
    !isDemo && !p.has.markets
      ? { to: "/capture", label: "Import Hargreaves Lansdown", hint: "No investments yet" }
      : null,
    !isDemo && !p.has.debts && p.has.markets
      ? { to: "/debts", label: "Add debts", hint: "Net worth counts assets only" }
      : null,
    !isDemo && !p.has.property && p.has.markets
      ? { to: "/property", label: "Add property", hint: "Home equity is not counted yet" }
      : null,
    !isDemo && !p.has.cashflow
      ? { to: "/cashflow", label: "Set up cashflow", hint: "Runway needs income and bills" }
      : null,
  ].filter(Boolean) as { to: string; label: string; hint: string }[];

  return (
    <div>
      <PageHeader
        title="Today"
        subtitle={`Where the household stands as of ${formatDate(asOf)}.`}
      />

      <PhoneHeadlineStrip
        netWorth={nw.netWorth.amount}
        assets={nw.totalAssets.amount}
        liabilities={nw.totalLiabilities.amount}
        monthlyNet={netMo}
      />

      <MetricStrip className="mb-[var(--space-section)] hidden md:grid">
        <MetricCard
          weight="hero"
          label="Net worth"
          info={<InfoTip term="netWorth" />}
          value={nw.netWorth.amount}
          iconTone="accent"
          icon={<IconChart size={16} />}
          footer={
            !isDemo && !p.has.debts && p.has.markets
              ? "Add debts for the full picture"
              : `Assets ${gbp(nw.totalAssets.amount, 0)}`
          }
        />
        <MetricCard weight="quiet" label="Assets" value={nw.totalAssets.amount} iconTone="positive" />
        <MetricCard
          weight="quiet"
          label="Liabilities"
          info={p.wApr != null ? <InfoTip term="apr" /> : undefined}
          value={nw.totalLiabilities.amount}
          iconTone="negative"
          footer={p.wApr != null ? `Average APR ${p.wApr.toFixed(1)}%` : undefined}
        />
        <MetricCard
          weight="quiet"
          label="Monthly net"
          info={<InfoTip term="monthlyNet" />}
          value={
            <Money
              value={netMo}
              size="lg"
              signed
              className="text-[length:var(--text-metric-quiet)] font-semibold leading-tight tracking-[-0.02em]"
            />
          }
          iconTone={netMo < 0 ? "negative" : netMo > 0 ? "positive" : "info"}
          footer={`Income ${gbp(incomeMo, 0)} · bills ${gbp(essentials, 0)}`}
        />
      </MetricStrip>

      <NeedsYouCard
        alerts={needs.householdAlerts}
        serverAlerts={needs.serverAlerts}
      />

      {p.has.markets || isDemo ? (
        <div className="mb-4">
          <DecisionBoardCard compact />
        </div>
      ) : null}

      {nextSteps.length > 0 ? (
        <Stagger className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {nextSteps.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 py-3 shadow-[var(--shadow-sm)] motion-card-hover motion-safe-only"
            >
              <span>
                <span className="block text-sm font-semibold text-[var(--color-ink)]">
                  {s.label}
                </span>
                <span className="text-xs text-[var(--color-muted)]">{s.hint}</span>
              </span>
              <span className="text-[var(--color-accent)]" aria-hidden>
                →
              </span>
            </Link>
          ))}
        </Stagger>
      ) : null}

      {/* This month in one card: money in and bills planned for this month,
          and how long cash lasts on regular bills. */}
      <Card className="mb-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold">This month</p>
          <Link
            to="/cashflow"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--color-accent)] hover:underline md:min-h-0"
          >
            Open Calendar
          </Link>
        </div>
        <dl className="mt-1 grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-[var(--color-muted)]">Income</dt>
            <dd className="font-semibold tabular">{gbp(incomeMo, 0)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
              Essentials <InfoTip term="essentials" />
            </dt>
            <dd className="font-semibold tabular">{gbp(essentials, 0)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--color-muted)]">Net</dt>
            <dd className="font-semibold tabular">
              <Money value={netMo} signed />
            </dd>
          </div>
        </dl>
        <div className="mt-3 border-t border-[var(--color-line)] pt-3">
          <p className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
            Cash runway <InfoTip term="runway" /> · target {RUNWAY_TARGET_MO} months
            of essentials
          </p>
          <p className="mt-0.5 text-lg font-semibold tabular">
            {runway >= 99 ? "∞" : runway.toFixed(1)} months
          </p>
          <ProgressBar
            className="mt-2"
            value={runway >= 99 ? RUNWAY_TARGET_MO : runway}
            max={RUNWAY_TARGET_MO}
            tone={runwayTone}
            label={`Cash ${gbp(cashBook.cashBalance, 0)} · regular bills ${gbp(p.runwayEssentials, 0)}/mo`}
          />
        </div>
      </Card>

      <Link
        to="/assets"
        className="flex min-h-12 items-center justify-between rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 text-sm font-semibold shadow-[var(--shadow-card)]"
      >
        Net worth by area, allocation and largest lines
        <span aria-hidden className="text-[var(--color-muted)]">
          ›
        </span>
      </Link>
    </div>
  );
}
