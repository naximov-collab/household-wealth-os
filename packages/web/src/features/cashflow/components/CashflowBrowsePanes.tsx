import type {
  BankAccount,
  BankTransaction,
  HistoricMonthRow,
} from "@investment-tracker/core";
import { CategorySpendSummary } from "@/features/cashflow/components/CategorySpendSummary";
import {
  CashflowPager,
  CashflowTxnTable,
} from "@/features/cashflow/components/CashflowTxnTable";
import { Button, EmptyHint } from "@/shared/ui";
import { cn, gbp } from "@/shared/format";

export function CategoryPane({
  monthRow,
  onSelectCategory,
  previewTxns,
}: {
  monthRow: HistoricMonthRow;
  onSelectCategory: (category: string) => void;
  previewTxns: BankTransaction[];
}) {
  return (
    <>
      <CategorySpendSummary
        monthRow={monthRow}
        onSelectCategory={onSelectCategory}
      />
      {previewTxns.length > 0 ? (
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Latest transactions this month
          </p>
          <ul className="space-y-1.5 text-sm">
            {previewTxns.map((t) => (
              <li
                key={t.id}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="min-w-0 truncate">
                  <span className="text-[11px] text-[var(--color-muted)]">
                    {t.date.slice(8, 10)}/{t.date.slice(5, 7)}
                  </span>
                  <span className="ml-2 font-medium">{t.description}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 tabular font-semibold",
                    t.amount >= 0 && "text-[var(--color-positive)]",
                  )}
                >
                  {gbp(t.amount, 2)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-[var(--color-muted)]">
            Tap a category above to see every transaction in it and change
            categories.
          </p>
        </div>
      ) : null}
    </>
  );
}

export function TxnPane({
  monthRow,
  category,
  categoryTxns,
  pageTxns,
  txnPage,
  txnPageCount,
  onTxnPage,
  onClearCategory,
  accountById,
  categories,
  isReadOnly,
  suppressedIds,
  onCategoryChange,
  onCreateCategory,
  onDelete,
}: {
  monthRow: HistoricMonthRow;
  category: string;
  categoryTxns: BankTransaction[];
  pageTxns: BankTransaction[];
  txnPage: number;
  txnPageCount: number;
  onTxnPage: (fn: (p: number) => number) => void;
  onClearCategory: () => void;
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
}) {
  return (
    <>
      <div className="mb-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <MonthSummary row={monthRow} />
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={onClearCategory}
        >
          Show all categories
        </Button>
      </div>
      <p className="mb-2 text-sm text-[var(--color-muted)]">
        <span className="font-semibold text-[var(--color-ink)]">{category}</span>
        {" · "}
        {categoryTxns.length} transaction{categoryTxns.length === 1 ? "" : "s"}
      </p>
      {categoryTxns.length === 0 ? (
        <EmptyHint>No transactions in this category.</EmptyHint>
      ) : (
        <>
          <CashflowTxnTable
            txns={pageTxns}
            accountById={accountById}
            categories={categories}
            isReadOnly={isReadOnly}
            suppressedIds={suppressedIds}
            onCategoryChange={onCategoryChange}
            onCreateCategory={onCreateCategory}
            onDelete={onDelete}
          />
          <CashflowPager
            page={txnPage}
            pageCount={txnPageCount}
            shown={pageTxns.length}
            total={categoryTxns.length}
            onPage={onTxnPage}
          />
        </>
      )}
    </>
  );
}

/** Phone: 2×2 metric grid so Transfers never clips. Wider: compact wrap. */
function MonthSummary({ row }: { row: HistoricMonthRow }) {
  const showTransfers = row.transferIn > 0 || row.transferOut > 0;
  return (
    <div
      className={cn(
        "mb-3 grid min-w-0 gap-x-3 gap-y-1.5 text-sm",
        showTransfers
          ? "grid-cols-2 sm:flex sm:flex-wrap sm:gap-y-1"
          : "grid-cols-3 sm:flex sm:flex-wrap sm:gap-y-1",
      )}
    >
      <span className="min-w-0">
        <span className="block text-[11px] text-[var(--color-muted)] sm:inline sm:text-sm sm:text-inherit">
          Income{" "}
        </span>
        <strong className="tabular text-[var(--color-positive)]">
          {gbp(row.income, 0)}
        </strong>
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] text-[var(--color-muted)] sm:inline sm:text-sm sm:text-inherit">
          Spend{" "}
        </span>
        <strong className="tabular">{gbp(row.spend, 0)}</strong>
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] text-[var(--color-muted)] sm:inline sm:text-sm sm:text-inherit">
          Net{" "}
        </span>
        <strong
          className={cn(
            "tabular",
            row.net >= 0
              ? "text-[var(--color-positive)]"
              : "text-[var(--color-negative)]",
          )}
        >
          {gbp(row.net, 0)}
        </strong>
      </span>
      {showTransfers ? (
        <span className="min-w-0 text-[var(--color-muted)]">
          <span className="block text-[11px] sm:inline sm:text-sm">
            Transfers{" "}
          </span>
          <span className="tabular text-[13px] sm:text-sm">
            +{gbp(row.transferIn, 0)} / −{gbp(row.transferOut, 0)}
          </span>
        </span>
      ) : null}
    </div>
  );
}
