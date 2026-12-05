/** Spend summaries + recent transaction list shown under Bank accounts. */

import { Link } from "react-router-dom";
import type {
  BankAccount,
  BankTransaction,
  CategorySpendRow,
} from "@investment-tracker/core";
import { Field, selectClass } from "@/shared/FormFields";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  EmptyHint,
  InfoTip,
} from "@/shared/ui";
import { cn, formatDate, gbp } from "@/shared/format";

export function SpendByCategoryCard({
  rows,
  isReadOnly,
  onRerunRules,
  onPushToCashflow,
}: {
  rows: CategorySpendRow[];
  isReadOnly: boolean;
  onRerunRules: () => void;
  onPushToCashflow: () => void;
}) {
  return (
    <Card className="mb-5">
      <CardHeader
        title="Spend by category"
        meta="Monthly average from imported transactions"
        info={<InfoTip term="keywordTagging" />}
        action={
          !isReadOnly ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onRerunRules}>
                Re-run rules
              </Button>
              <Button size="sm" onClick={onPushToCashflow}>
                Push to cashflow
              </Button>
            </div>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <EmptyHint>
          No categorised spend yet. Import a statement to see monthly averages.
        </EmptyHint>
      ) : (
        <ul className="space-y-2 text-sm">
          {rows.map((row) => (
            <li
              key={row.category}
              className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2"
            >
              <span className="min-w-0">
                <span className="font-medium">{row.category}</span>
                <span className="ml-2 text-[11px] text-[var(--color-muted)]">
                  {row.kind} · {row.txnCount} transaction
                  {row.txnCount === 1 ? "" : "s"}
                </span>
              </span>
              <span className="shrink-0 tabular font-semibold">
                {gbp(row.monthlyAverage, 0)}
                <span className="text-[11px] font-normal text-[var(--color-muted)]">
                  /mo
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-[var(--color-muted)]">
        <strong>Push to cashflow</strong> seeds the{" "}
        <Link
          className="font-semibold text-[var(--color-accent)]"
          to="/cashflow/forecast"
        >
          Plan
        </Link>{" "}
        with these monthly averages. Categories still shows your imported
        transactions. If an average looks wrong, re-tag those transactions on
        Categories first.
      </p>
    </Card>
  );
}

export function OutflowsCard({
  outflows,
}: {
  outflows: Array<{ month: string; amount: number }>;
}) {
  return (
    <Card className="mb-5">
      <CardHeader title="Money out by month" meta="From imported statements" />
      <ul className="space-y-1 text-sm">
        {outflows.map((o) => (
          <li key={o.month} className="flex justify-between tabular">
            <span>{o.month}</span>
            <span className="font-medium">{gbp(o.amount, 0)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function RecentTransactionsCard({
  transactions,
  accounts,
  categories,
  isReadOnly,
  onUpdateTransaction,
  onClearAll,
}: {
  transactions: BankTransaction[];
  accounts: BankAccount[];
  categories: string[];
  isReadOnly: boolean;
  onUpdateTransaction: (t: BankTransaction) => void;
  onClearAll: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Recent transactions"
        meta={`${transactions.length} imported · change a category any time`}
        action={
          !isReadOnly ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-[var(--color-negative)] hover:text-[var(--color-negative)]"
              onClick={onClearAll}
            >
              Delete transactions
            </Button>
          ) : null
        }
      />
      <ul className="max-h-96 space-y-2 overflow-y-auto text-sm">
        {transactions.slice(0, 50).map((t) => {
          const acc = accounts.find((a) => a.id === t.accountId);
          return (
            <li
              key={t.id}
              className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--color-line)] pb-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.description}</p>
                <p className="text-[11px] text-[var(--color-muted)]">
                  {formatDate(t.date)}
                  {acc ? ` · ${acc.label}` : ""}
                </p>
                {!isReadOnly ? (
                  <Field label="Category" className="mt-1.5 sm:max-w-xs">
                    <select
                      className={selectClass}
                      value={t.category ?? "Other"}
                      onChange={(e) =>
                        onUpdateTransaction({ ...t, category: e.target.value })
                      }
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : (
                  <Chip tone="neutral">{t.category ?? "Other"}</Chip>
                )}
              </div>
              <span
                className={cn(
                  "shrink-0 tabular font-semibold",
                  t.amount >= 0
                    ? "text-[var(--color-positive)]"
                    : "text-[var(--color-ink)]",
                )}
              >
                {gbp(t.amount, 2)}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
