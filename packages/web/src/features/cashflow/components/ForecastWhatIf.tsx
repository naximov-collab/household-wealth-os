import { useMemo, useState } from "react";
import { runSpendScenario, type CashflowBook } from "@investment-tracker/core";
import { thisMonth } from "@/features/cashflow/lib/cashflowForm";
import {
  Field,
  FormGrid,
  inputClass,
  moneyInputProps,
} from "@/shared/FormFields";
import { Card, CardHeader } from "@/shared/ui";

/** Quick one-off spend what-if layered on top of the forecast book. */
export function ForecastWhatIf({
  book,
  horizon,
}: {
  book: CashflowBook;
  horizon: number;
}) {
  const [scAmount, setScAmount] = useState(500);
  const [scLabel, setScLabel] = useState("One-off spend");
  const [scMonth, setScMonth] = useState(thisMonth());

  const scenario = useMemo(
    () =>
      runSpendScenario(
        book,
        {
          label: scLabel,
          amount: scAmount,
          whenMonth: scMonth,
          funding: "cash",
        },
        Math.max(horizon, 18),
      ),
    [book, scAmount, scLabel, scMonth, horizon],
  );

  return (
    <Card>
      <CardHeader
        title="What if I spend…"
        meta="A one-off spend on top of the forecast"
      />
      <FormGrid cols={3}>
        <Field label="What">
          <input
            className={inputClass}
            value={scLabel}
            onChange={(e) => setScLabel(e.target.value)}
          />
        </Field>
        <Field label="Amount £">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={scAmount || ""}
            onChange={(e) => setScAmount(Number(e.target.value))}
          />
        </Field>
        <Field label="Month">
          <input
            type="month"
            className={inputClass}
            value={scMonth}
            onChange={(e) => setScMonth(e.target.value)}
          />
        </Field>
      </FormGrid>
      <p className="mt-3 text-sm leading-relaxed">{scenario.narrative}</p>
      <p className="mt-2 text-xs text-[var(--color-muted)]">
        For a large purchase, compare paying cash, taking a loan, or waiting in
        Big purchase below.
      </p>
    </Card>
  );
}
