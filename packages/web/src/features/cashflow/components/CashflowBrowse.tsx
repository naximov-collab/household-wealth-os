import type {
  BankAccount,
  BankTransaction,
  HistoricMonthRow,
} from "@investment-tracker/core";
import { monthLabel } from "@investment-tracker/core";
import {
  CategoryPane,
  TxnPane,
} from "@/features/cashflow/components/CashflowBrowsePanes";
import {
  Button,
  Card,
  CardHeader,
  EmptyHint,
  FilterBar,
  FilterPill,
} from "@/shared/ui";
import { cn, gbp } from "@/shared/format";

function monthShort(ym: string): string {
  return monthLabel(ym).replace(/\s+\d{4}$/, "");
}

/** Card title names the statement month so it is not read as the open calendar month. */
function statementSpendTitle(ym: string | null): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "Spending";
  const [y, m] = ym.split("-").map(Number);
  const name = new Date(Date.UTC(y!, (m ?? 1) - 1, 1)).toLocaleDateString(
    "en-GB",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
  return `Spending in ${name}`;
}

export function CashflowBrowse({
  years,
  activeYear,
  onSelectYear,
  months,
  activeMonth,
  onSelectMonth,
  monthRow,
  category,
  onSelectCategory,
  onClearCategory,
  categoryTxns,
  pageTxns,
  txnPage,
  txnPageCount,
  onTxnPage,
  accountById,
  categories,
  isReadOnly,
  suppressedIds,
  onCategoryChange,
  onCreateCategory,
  onDelete,
  monthPreviewTxns = [],
}: {
  years: string[];
  activeYear: string | null;
  onSelectYear: (year: string) => void;
  months: HistoricMonthRow[];
  activeMonth: string | null;
  onSelectMonth: (month: string) => void;
  monthRow: HistoricMonthRow | null;
  category: string | null;
  onSelectCategory: (category: string) => void;
  onClearCategory: () => void;
  categoryTxns: BankTransaction[];
  pageTxns: BankTransaction[];
  txnPage: number;
  txnPageCount: number;
  onTxnPage: (fn: (p: number) => number) => void;
  accountById: Map<string, BankAccount>;
  categories: string[];
  isReadOnly: boolean;
  suppressedIds: Set<string>;
  onCategoryChange: (
    t: BankTransaction,
    next: string,
    meta?: { created?: boolean },
  ) => void;
  onCreateCategory: (name: string) => void;
  onDelete: (t: BankTransaction) => void;
  monthPreviewTxns?: BankTransaction[];
}) {
  return (
    <Card className="mb-5">
      <CardHeader
        title={statementSpendTitle(activeMonth)}
        meta={
          activeMonth
            ? "Statement month — largest categories first. Tap one to open its transactions"
            : "Largest categories first — tap one to open its transactions"
        }
      />

      {years.length === 0 ? (
        <EmptyHint>No dated transactions yet. Upload a statement to start.</EmptyHint>
      ) : (
        <FilterBar>
          {years.map((y) => (
            <FilterPill
              key={y}
              active={activeYear === y}
              onClick={() => onSelectYear(y)}
            >
              {y}
            </FilterPill>
          ))}
        </FilterBar>
      )}

      {activeYear ? (
        <nav
          className="mt-3 flex flex-wrap items-center gap-1 text-sm"
          aria-label="Categories path"
        >
          <Crumb current={!activeMonth} onClick={() => onSelectYear(activeYear)}>
            {activeYear}
          </Crumb>
          {activeMonth ? (
            <>
              <Sep />
              <Crumb current={!category} onClick={() => onSelectMonth(activeMonth)}>
                {monthLabel(activeMonth)}
              </Crumb>
            </>
          ) : null}
          {category ? (
            <>
              <Sep />
              <Crumb current>{category}</Crumb>
            </>
          ) : null}
        </nav>
      ) : null}

      {months.length === 0 ? (
        <EmptyHint className="mt-4">
          No months in this year for that account. Pick another account or year.
        </EmptyHint>
      ) : (
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(12.5rem,15.5rem)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 lg:sticky lg:top-3 lg:border-r lg:border-[var(--color-line)] lg:pr-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              Months
            </p>
            {/*
              Months intentionally scroll sideways on a phone — do not wrap
              into a tall stack. Parent min-w-0 keeps the page from growing
              with the pill row.
            */}
            <div className="min-w-0 lg:hidden">
              <FilterBar className="max-w-full">
                {months.map((row) => (
                  <FilterPill
                    key={row.month}
                    active={activeMonth === row.month}
                    onClick={() => onSelectMonth(row.month)}
                  >
                    {monthShort(row.month)}
                    <span className="ml-1.5 tabular text-[11px] opacity-80">
                      {gbp(row.net, 0)}
                    </span>
                  </FilterPill>
                ))}
              </FilterBar>
            </div>
            <div className="hidden max-h-[28rem] flex-col gap-0.5 overflow-auto lg:flex">
              {months.map((row) => {
                const sel = activeMonth === row.month;
                return (
                  <button
                    key={row.month}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => onSelectMonth(row.month)}
                    className={cn(
                      "flex w-full items-baseline justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35",
                      sel
                        ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                        : "text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]",
                    )}
                  >
                    <span className="text-sm font-semibold">
                      {monthShort(row.month)}
                    </span>
                    <span
                      className={cn(
                        "tabular text-xs font-medium",
                        sel
                          ? ""
                          : row.net >= 0
                            ? "text-[var(--color-positive)]"
                            : "text-[var(--color-muted)]",
                      )}
                    >
                      {gbp(row.net, 0)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-0">
            {monthRow ? (
              category ? (
                <TxnPane
                  monthRow={monthRow}
                  category={category}
                  categoryTxns={categoryTxns}
                  pageTxns={pageTxns}
                  txnPage={txnPage}
                  txnPageCount={txnPageCount}
                  onTxnPage={onTxnPage}
                  onClearCategory={onClearCategory}
                  accountById={accountById}
                  categories={categories}
                  isReadOnly={isReadOnly}
                  suppressedIds={suppressedIds}
                  onCategoryChange={onCategoryChange}
                  onCreateCategory={onCreateCategory}
                  onDelete={onDelete}
                />
              ) : (
                <CategoryPane
                  monthRow={monthRow}
                  onSelectCategory={onSelectCategory}
                  previewTxns={monthPreviewTxns}
                />
              )
            ) : (
              <EmptyHint>Pick a month to see its categories.</EmptyHint>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function Crumb({
  children,
  current,
  onClick,
}: {
  children: string;
  current?: boolean;
  onClick?: () => void;
}) {
  if (current || !onClick) {
    return (
      <span
        className="font-semibold text-[var(--color-ink)]"
        aria-current={current ? "page" : undefined}
      >
        {children}
      </span>
    );
  }
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      {children}
    </Button>
  );
}

function Sep() {
  return (
    <span className="text-[var(--color-muted)]" aria-hidden>
      /
    </span>
  );
}
