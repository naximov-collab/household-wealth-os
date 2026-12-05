import type { BankAccount, BankTransaction } from "@investment-tracker/core";
import type { LastBankImport } from "@/features/banking/lib/bankCsvImport";
import {
  CashflowPager,
  CashflowTxnTable,
} from "@/features/cashflow/components/CashflowTxnTable";
import {
  Field,
  checkboxClass,
  inputClass,
  selectClass,
} from "@/shared/FormFields";
import { cn, formatDate } from "@/shared/format";
import { Button, Card, CardHeader, EmptyHint } from "@/shared/ui";

/** Recently imported lines, shown once after a CSV upload. */
export function ImportPreviewCard({
  lastImport,
  txns,
}: {
  lastImport: LastBankImport;
  txns: BankTransaction[];
}) {
  return (
    <Card className="mb-5 border-[var(--color-accent)]/25 bg-[var(--color-wash-accent)] shadow-none">
      <CardHeader
        title={`${lastImport.added} new transaction${lastImport.added === 1 ? "" : "s"} from ${lastImport.fileName}`}
        meta={`${lastImport.accountLabel}${
          lastImport.from && lastImport.to
            ? ` · ${lastImport.from.slice(0, 7)} – ${lastImport.to.slice(0, 7)}`
            : ""
        }`}
      />
      <ul className="space-y-1.5 text-sm">
        {txns.map((t) => (
          <li key={t.id} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">
              <span className="text-[11px] text-[var(--color-muted)]">
                {formatDate(t.date)}
              </span>
              <span className="ml-2 font-medium">{t.description}</span>
            </span>
            <span
              className={cn(
                "shrink-0 tabular font-semibold",
                t.amount >= 0 && "text-[var(--color-positive)]",
              )}
            >
              {t.amount >= 0 ? "+" : "−"}
              {Math.abs(t.amount).toLocaleString("en-GB", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-[var(--color-muted)]">
        Year and month below are set to this import. Change them anytime.
      </p>
    </Card>
  );
}

export function FindTransactionsCard({
  accounts,
  accountFilter,
  onAccountFilter,
  searchInput,
  onSearchInput,
  onClearSearch,
  showFlexTwins,
  onShowFlexTwins,
  twinCount,
  searchStale,
  isReadOnly,
  onRerunRules,
  msg,
}: {
  accounts: BankAccount[];
  accountFilter: string;
  onAccountFilter: (id: string) => void;
  searchInput: string;
  onSearchInput: (value: string) => void;
  onClearSearch: () => void;
  showFlexTwins: boolean;
  onShowFlexTwins: (on: boolean) => void;
  twinCount: number;
  searchStale: boolean;
  isReadOnly: boolean;
  onRerunRules: () => void;
  msg: string | null;
}) {
  return (
    <Card className="mb-5">
      <CardHeader
        title="Find transactions"
        meta="Description · amount · date · category · account"
        action={
          !isReadOnly ? (
            <Button variant="ghost" size="sm" onClick={onRerunRules}>
              Re-run category rules
            </Button>
          ) : null
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Account" className="sm:col-span-1">
          <select
            className={selectClass}
            value={accountFilter}
            onChange={(e) => onAccountFilter(e.target.value)}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
                {a.institution ? ` · ${a.institution}` : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Search" className="sm:col-span-2">
          <div className="flex gap-2">
            <input
              className={inputClass}
              value={searchInput}
              onChange={(e) => onSearchInput(e.target.value)}
              placeholder="e.g. waitrose · 3116.31 · £20,000 · april 2026 · 29/04/2026"
              autoComplete="off"
              spellCheck={false}
            />
            {searchInput ? (
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0"
                onClick={onClearSearch}
              >
                Clear search
              </Button>
            ) : null}
          </div>
        </Field>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <label className="flex min-h-11 items-center gap-2 text-xs font-medium sm:min-h-0">
          <input
            type="checkbox"
            className={checkboxClass}
            checked={showFlexTwins}
            onChange={(e) => onShowFlexTwins(e.target.checked)}
          />
          Show Flex twins
          {twinCount > 0 ? ` (${twinCount} hidden)` : ""}
        </label>
        <p className="text-[11px] text-[var(--color-muted)]">
          Monzo often lists one purchase twice — a short and a long name, a
          Flex “left to pay” line, or a copy on another account — so the
          duplicates are folded into one.
          {searchStale ? (
            <span className="ml-2 font-medium text-[var(--color-accent)]">
              Updating…
            </span>
          ) : null}
        </p>
      </div>
      {msg ? (
        <p className="mt-2 text-sm text-[var(--color-accent)]" role="status">
          {msg}
        </p>
      ) : null}
    </Card>
  );
}

export function SearchResultsCard({
  query,
  queryActive,
  stale,
  hits,
  pageTxns,
  page,
  pageCount,
  pageSize,
  onPage,
  onBack,
  accountById,
  categories,
  isReadOnly,
  suppressedIds,
  onCategoryChange,
  onCreateCategory,
  onDelete,
}: {
  query: string;
  queryActive: boolean;
  stale: boolean;
  hits: BankTransaction[];
  pageTxns: BankTransaction[];
  page: number;
  pageCount: number;
  pageSize: number;
  onPage: (fn: (p: number) => number) => void;
  onBack: () => void;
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
    <Card
      className={cn(
        "mb-5 transition-opacity",
        stale ? "opacity-70" : "opacity-100",
      )}
    >
      <CardHeader
        title="Search results"
        meta={
          !queryActive
            ? "Searching…"
            : hits.length === 0
              ? "No matches"
              : `${hits.length.toLocaleString()} match${
                  hits.length === 1 ? "" : "es"
                } · ${pageSize} per page`
        }
        action={
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back to months
          </Button>
        }
      />
      {!queryActive ? (
        <EmptyHint>Searching…</EmptyHint>
      ) : hits.length === 0 ? (
        <EmptyHint>
          Nothing matched “{query}”. Try part of the description, a round
          amount, or a month name.
        </EmptyHint>
      ) : (
        <>
          <div className="mt-3">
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
          </div>
          <CashflowPager
            page={page}
            pageCount={pageCount}
            shown={pageTxns.length}
            total={hits.length}
            onPage={onPage}
          />
        </>
      )}
    </Card>
  );
}
