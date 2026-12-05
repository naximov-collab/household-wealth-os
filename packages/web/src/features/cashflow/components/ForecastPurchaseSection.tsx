import { useMemo, useState } from "react";
import {
  PURCHASE_PRESETS,
  compareBigPurchase,
  type CashflowBook,
  type MonthlyFlow,
} from "@investment-tracker/core";
import { CashPathChart } from "@/features/cashflow/components/CashPathChart";
import { thisMonth } from "@/features/cashflow/lib/cashflowForm";
import {
  Field,
  FormGrid,
  inputClass,
  integerInputProps,
  moneyInputProps,
} from "@/shared/FormFields";
import { CHART_COLOR } from "@/shared/chartTokens";
import { cn, gbp } from "@/shared/format";
import {
  Card,
  CardHeader,
  Chip,
  FilterBar,
  FilterPill,
  InfoTip,
} from "@/shared/ui";

const PURCHASE_COLORS: Record<string, string> = {
  cash: CHART_COLOR.forecast,
  loan: CHART_COLOR.compare,
  delay: CHART_COLOR.warn,
  skip: CHART_COLOR.muted,
};

export function ForecastPurchaseSection({
  book,
  forecast,
}: {
  book: CashflowBook;
  forecast: MonthlyFlow[];
}) {
  const [bpLabel, setBpLabel] = useState("Car");
  const [bpAmount, setBpAmount] = useState(12_000);
  const [bpWhen, setBpWhen] = useState(thisMonth());
  const [bpDelay, setBpDelay] = useState(6);
  const [bpApr, setBpApr] = useState(7.9);
  const [bpTerm, setBpTerm] = useState(36);
  const [bpSelected, setBpSelected] = useState("cash");

  const comparison = useMemo(
    () =>
      compareBigPurchase(book, {
        label: bpLabel,
        amount: bpAmount,
        whenMonth: bpWhen,
        delayMonths: bpDelay,
        loanAprPct: bpApr,
        loanTermMonths: bpTerm,
      }),
    [book, bpLabel, bpAmount, bpWhen, bpDelay, bpApr, bpTerm],
  );

  const active =
    comparison.options.find((o) => o.id === bpSelected) ??
    comparison.options[0];

  return (
    <div id="big-purchase" className="mb-5 scroll-mt-4">
      <Card>
        <CardHeader
          title="Big purchase"
          meta="Pay cash · take a loan · wait · on top of this forecast"
        />
        <FilterBar className="mb-3 sm:flex-wrap">
          {PURCHASE_PRESETS.map((p) => (
            <FilterPill
              key={p.id}
              active={bpLabel === p.label && bpAmount === p.amount}
              onClick={() => {
                setBpLabel(p.label);
                setBpAmount(p.amount);
              }}
            >
              {p.label} · {gbp(p.amount, 0)}
            </FilterPill>
          ))}
        </FilterBar>
        <FormGrid cols={3}>
          <Field label="What">
            <input
              className={inputClass}
              value={bpLabel}
              onChange={(e) => setBpLabel(e.target.value)}
            />
          </Field>
          <Field label="Amount £">
            <input
              {...moneyInputProps}
              className={inputClass}
              value={bpAmount || ""}
              onChange={(e) => setBpAmount(Number(e.target.value))}
            />
          </Field>
          <Field label="When">
            <input
              type="month"
              className={inputClass}
              value={bpWhen}
              onChange={(e) => setBpWhen(e.target.value)}
            />
          </Field>
          <Field label="Wait (months)">
            <input
              {...integerInputProps}
              min={1}
              className={inputClass}
              value={bpDelay}
              onChange={(e) => setBpDelay(Number(e.target.value))}
            />
          </Field>
          <Field
            label="Loan APR %"
            hint={
              <>
                Yearly borrowing cost <InfoTip term="apr" />
              </>
            }
          >
            <input
              {...moneyInputProps}
              step="0.1"
              className={inputClass}
              value={bpApr}
              onChange={(e) => setBpApr(Number(e.target.value))}
            />
          </Field>
          <Field label="Loan term (months)">
            <input
              {...integerInputProps}
              className={inputClass}
              value={bpTerm}
              onChange={(e) => setBpTerm(Number(e.target.value))}
            />
          </Field>
        </FormGrid>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {comparison.options.map((opt) => {
            const r = opt.result!;
            const isRec = comparison.recommendedId === opt.id;
            const isSel = bpSelected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isSel}
                onClick={() => setBpSelected(opt.id)}
                className={cn(
                  "rounded-[var(--radius-lg)] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35",
                  isSel
                    ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 shadow-[var(--shadow-sm)]"
                    : "border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-accent)]/50",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{opt.title}</p>
                  {isRec ? <Chip tone="accent">Best fit</Chip> : null}
                </div>
                <p className="mt-2 text-2xl font-semibold tabular">
                  {r.runwayMonthsAfter >= 99
                    ? "∞"
                    : r.runwayMonthsAfter.toFixed(1)}
                  <span className="ml-1 text-sm font-medium text-[var(--color-muted)]">
                    months runway
                  </span>
                </p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  Was {r.runwayMonthsBefore.toFixed(1)} months · interest{" "}
                  {gbp(r.totalInterest, 0)}
                </p>
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold">{active?.title ?? "Scenario"}</p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--color-muted)]">
              {active?.result?.narrative}
            </p>
          </div>
          <CashPathChart
            series={[
              {
                id: "base",
                label: "Current forecast",
                color: CHART_COLOR.muted,
                dashed: true,
                points: forecast.slice(0, 18).map((p) => ({
                  month: p.month,
                  balance: p.balanceEnd,
                })),
              },
              {
                id: "sel",
                label: active?.title ?? "Selected",
                color: PURCHASE_COLORS[bpSelected] ?? CHART_COLOR.forecast,
                points: active?.result?.cashPath.slice(0, 18) ?? [],
              },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}
