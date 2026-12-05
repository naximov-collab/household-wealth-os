import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  defaultRetirementAssumptions,
  projectRetirement,
  type RetirementAssumptions,
  currentDate,
} from "@investment-tracker/core";
import { CashPathChart } from "@/features/cashflow/components/CashPathChart";
import { CHART_COLOR } from "@/shared/chartTokens";
import {
  Field,
  FormGrid,
  inputClass,
  integerInputProps,
  moneyInputProps,
} from "@/shared/FormFields";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
  Skeleton,
} from "@/shared/ui";
import { IconClock } from "@/shared/icons";
import { gbp } from "@/shared/format";
import {
  buildLiveNetWorthLines,
  householdNetWorth,
  investableFromLines,
} from "@/features/home/lib/householdSnapshot";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useWealth } from "@/features/wealth/WealthContext";

export function RetirementPage() {
  const { isDemo } = useAppMode();
  const { snapshot, marketValueOf, loading } = usePortfolio();
  const {
    propertyLines,
    liabilityLines,
    equityLines,
    privateLines,
    cryptoLines,
  } = useWealth();
  const { cashLine, book } = useCashflow();
  const { bankLines } = useBanking();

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

  const investable = investableFromLines(lines);
  // Seed monthly contribution from cashflow surplus if positive
  const defaultMonthly = Math.max(
    0,
    Math.round(
      (book.items
        .filter((i) => i.kind === "income")
        .reduce((s, i) => s + (i.cadence === "monthly" ? i.amount : 0), 0) -
        book.items
          .filter((i) => i.kind !== "income")
          .reduce(
            (s, i) => s + (i.cadence === "monthly" ? i.amount : 0),
            0,
          )) *
        0.3,
    ),
  );

  const [form, setForm] = useState<RetirementAssumptions>(() => ({
    ...defaultRetirementAssumptions(investable || 250_000),
    monthlyContribution:
      defaultMonthly > 100 ? defaultMonthly : 1_500,
  }));

  // Keep portfolioToday in sync when live investable changes (user can override)
  const assumptions: RetirementAssumptions = {
    ...form,
    portfolioToday:
      form.portfolioToday === 0 && investable > 0
        ? investable
        : form.portfolioToday,
  };

  const plan = useMemo(
    () => projectRetirement(assumptions),
    [assumptions],
  );

  if (loading && !isDemo) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading retirement plan">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
      </div>
    );
  }

  const pathChart = plan.path.map((p) => ({
    month: String(p.age),
    balance: p.portfolioBase,
  }));
  // Core's annualGapToday is need − sustainable (positive = shortfall);
  // the card shows sustainable − need so positive means room to spare.
  const yearlyRoom = 0 - plan.annualGapToday;

  return (
    <div>
      <PageHeader
        title="Retirement"
        subtitle="Whether today's savings can fund the retirement you have in mind."
        meta={<Disclaimer variant="chip" />}
        actions={
          <Link to="/plan/stress">
            <Button variant="secondary" size="sm">
              Open Stress
            </Button>
          </Link>
        }
      />

      <MetricStrip className="mb-[var(--space-section)]">
        <MetricCard
          weight="hero"
          label={yearlyRoom >= 0 ? "Yearly headroom" : "Yearly shortfall"}
          info={
            <InfoTip text="Sustainable spend minus the spend you plan to draw from the portfolio, in today's money. Headroom means the 4% draw covers the plan; a shortfall is what is still to fund each year." />
          }
          value={
            <Money
              value={yearlyRoom}
              size="lg"
              signed
              className="text-[length:var(--text-metric-lead)] font-bold leading-none tracking-[-0.035em] sm:text-[length:var(--text-hero)]"
            />
          }
          iconTone={yearlyRoom >= 0 ? "positive" : "negative"}
          tone={yearlyRoom >= 0 ? "positive" : "negative"}
          icon={<IconClock size={16} />}
          footer={
            plan.extraMonthlyToCloseGap != null &&
            plan.extraMonthlyToCloseGap > 0
              ? `Roughly ${gbp(plan.extraMonthlyToCloseGap, 0)}/mo more would close it`
              : undefined
          }
        />
        <MetricCard
          weight="quiet"
          label="Portfolio at retirement"
          value={plan.portfolioAtRetirementBase}
          iconTone="accent"
          footer="Base case"
        />
        <MetricCard
          weight="quiet"
          label="Yearly spend"
          value={plan.spendAtRetirement}
          iconTone="info"
          footer="In future £, after inflation"
        />
        <MetricCard
          weight="quiet"
          label="Sustainable spend"
          info={<InfoTip term="fourPercentRule" />}
          value={plan.sustainableSpendFromPortfolioBase}
          iconTone="neutral"
          footer="4% of the portfolio at retirement, each year"
        />
      </MetricStrip>

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Assumptions"
            meta="Change any figure and the plan updates"
          />
          <FormGrid>
            <Field label="Current age">
              <input
                {...integerInputProps}
                className={inputClass}
                value={form.currentAge}
                onChange={(e) =>
                  setForm({ ...form, currentAge: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Retirement age">
              <input
                {...integerInputProps}
                className={inputClass}
                value={form.targetAge}
                onChange={(e) =>
                  setForm({ ...form, targetAge: Number(e.target.value) })
                }
              />
            </Field>
            <Field
              label="Portfolio today"
              hint={`£ · household investments today ≈ ${gbp(investable, 0)}: markets, crypto, cash, and share plans`}
            >
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.portfolioToday || investable || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    portfolioToday: Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field
              label="Monthly contribution"
              hint="£ added each month until retirement"
            >
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.monthlyContribution}
                onChange={(e) =>
                  setForm({
                    ...form,
                    monthlyContribution: Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field label="Yearly spend" hint="£ per year in today's money">
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.annualSpendToday}
                onChange={(e) =>
                  setForm({
                    ...form,
                    annualSpendToday: Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field
              label="Other retirement income"
              hint="£ per year in today's money: pensions, rent"
            >
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.otherIncomeAnnualToday}
                onChange={(e) =>
                  setForm({
                    ...form,
                    otherIncomeAnnualToday: Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field label="Inflation" hint="% per year">
              <input
                {...moneyInputProps}
                step="0.1"
                className={inputClass}
                value={form.inflationPct * 100}
                onChange={(e) =>
                  setForm({
                    ...form,
                    inflationPct: Number(e.target.value) / 100,
                  })
                }
              />
            </Field>
            <Field
              label="Return, base case"
              hint="% per year above inflation"
            >
              <input
                {...moneyInputProps}
                step="0.1"
                className={inputClass}
                value={form.realReturnBase * 100}
                onChange={(e) =>
                  setForm({
                    ...form,
                    realReturnBase: Number(e.target.value) / 100,
                  })
                }
              />
            </Field>
            <Field
              label="Return, cautious"
              hint="% per year above inflation"
            >
              <input
                {...moneyInputProps}
                step="0.1"
                className={inputClass}
                value={form.realReturnCautious * 100}
                onChange={(e) =>
                  setForm({
                    ...form,
                    realReturnCautious: Number(e.target.value) / 100,
                  })
                }
              />
            </Field>
            <Field
              label="Return, optimistic"
              hint="% per year above inflation"
            >
              <input
                {...moneyInputProps}
                step="0.1"
                className={inputClass}
                value={form.realReturnOptimistic * 100}
                onChange={(e) =>
                  setForm({
                    ...form,
                    realReturnOptimistic: Number(e.target.value) / 100,
                  })
                }
              />
            </Field>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader
            title="Portfolio path"
            meta={`Age ${assumptions.currentAge} to ${assumptions.targetAge + assumptions.yearsInRetirement} · base, cautious, and optimistic`}
          />
          <CashPathChart
            series={[
              {
                id: "base",
                label: "Base",
                color: CHART_COLOR.actual,
                points: pathChart,
              },
              {
                id: "caut",
                label: "Cautious",
                color: CHART_COLOR.muted,
                dashed: true,
                points: plan.path.map((p) => ({
                  month: String(p.age),
                  balance: p.portfolioCautious,
                })),
              },
              {
                id: "opt",
                label: "Optimistic",
                color: CHART_COLOR.compare,
                dashed: true,
                points: plan.path.map((p) => ({
                  month: String(p.age),
                  balance: p.portfolioOptimistic,
                })),
              },
            ]}
            height={128}
          />
          <p className="mt-3 text-sm leading-relaxed">{plan.narrative}</p>
          {plan.depletesAtAge != null ? (
            <Chip tone="warn">
              Base case may run out around age {plan.depletesAtAge}
            </Chip>
          ) : (
            <Chip tone="positive">Base case lasts the whole plan</Chip>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Year by year" meta="Every few years along the path" />
        {/* Fits a phone: no forced width, Stage only from sm up. */}
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-[var(--color-canvas)] text-xs text-[var(--color-muted)]">
              <tr>
                <th className="px-2 py-2">Age</th>
                <th className="hidden px-2 py-2 sm:table-cell">Stage</th>
                <th className="px-2 py-2 text-right">Cautious</th>
                <th className="px-2 py-2 text-right">Base</th>
                <th className="px-2 py-2 text-right">Optimistic</th>
              </tr>
            </thead>
            <tbody>
              {plan.path
                .filter(
                  (_, i) =>
                    i % Math.max(1, Math.floor(plan.path.length / 20)) === 0 ||
                    i === plan.path.length - 1,
                )
                .map((p) => (
                  <tr
                    key={`${p.age}-${p.phase}`}
                    className="border-t border-[var(--color-line)]"
                  >
                    <td className="px-2 py-1.5 font-medium">{p.age}</td>
                    <td className="hidden px-2 py-1.5 text-xs text-[var(--color-muted)] sm:table-cell">
                      {p.phase}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular">
                      {gbp(p.portfolioCautious, 0)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular font-semibold">
                      {gbp(p.portfolioBase, 0)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular">
                      {gbp(p.portfolioOptimistic, 0)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
