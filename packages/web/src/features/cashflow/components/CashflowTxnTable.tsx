import {
  isMonzoLeftToPayDescription,
  newCategoryId,
  type BankAccount,
  type BankTransaction,
} from "@investment-tracker/core";
import { CategoryCombobox } from "@/features/banking/components/CategoryCombobox";
import { Button, Chip } from "@/shared/ui";
import { cn, formatDate, gbp } from "@/shared/format";

export function CashflowTxnTable({
  txns,
  accountById,
  categories,
  isReadOnly,
  suppressedIds,
  onCategoryChange,
  onCreateCategory,
  onDelete,
}: {
  txns: BankTransaction[];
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
      {/* Phone: stacked rows — wide ledger columns never fit at 390px */}
      <ul className="space-y-1.5 md:hidden" aria-label="Transactions">
        {txns.map((t) => {
          const acc = accountById.get(t.accountId);
          const flexTwin =
            suppressedIds.has(t.id) ||
            isMonzoLeftToPayDescription(t.description);
          return (
            <li
              key={t.id}
              className="min-w-0 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5"
            >
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-semibold leading-tight">
                  {t.description}
                </p>
                <span
                  className={cn(
                    "shrink-0 tabular text-sm font-semibold",
                    t.amount >= 0 && "text-[var(--color-positive)]",
                  )}
                >
                  {gbp(t.amount, 2)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[var(--color-muted)]">
                {formatDate(t.date)}
                {" · "}
                {acc?.label ?? "Unknown"}
                {acc?.institution ? ` · ${acc.institution}` : ""}
                {flexTwin ? " · Flex twin" : ""}
              </p>
              <div className="mt-2 flex min-w-0 flex-wrap items-start gap-2">
                {isReadOnly ? (
                  <Chip tone="neutral">{t.category ?? "Other"}</Chip>
                ) : (
                  <div className="min-w-0 flex-1">
                    <CategoryCombobox
                      value={t.category ?? "Other"}
                      options={categories}
                      compact
                      onChange={(next, meta) =>
                        onCategoryChange(t, next, meta)
                      }
                      onCreate={onCreateCategory}
                    />
                  </div>
                )}
                {!isReadOnly ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="!h-8 !min-h-8 !min-w-0 !px-1.5 !py-0 text-[11px] font-medium leading-none"
                    onClick={() => onDelete(t)}
                  >
                    <span className="text-[var(--color-negative)]">Delete</span>
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

    <div className="data-table-wrap hidden max-h-[28rem] overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-line)] md:block">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead className="sticky top-0 bg-[var(--color-canvas)] text-xs text-[var(--color-muted)]">
          <tr>
            <th className="px-2 py-2 font-semibold">Date</th>
            <th className="px-2 py-2 font-semibold">Account</th>
            <th className="px-2 py-2 font-semibold">Description</th>
            <th className="px-2 py-2 font-semibold">Category</th>
            <th className="px-2 py-2 text-right font-semibold">Amount</th>
            {!isReadOnly ? (
              <th className="px-2 py-2 text-right font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {txns.map((t) => {
            const acc = accountById.get(t.accountId);
            return (
              <tr key={t.id} className="border-t border-[var(--color-line)]">
                <td className="px-2 py-1.5 whitespace-nowrap">
                  {formatDate(t.date)}
                </td>
                <td className="px-2 py-1.5">
                  <span className="font-medium">{acc?.label ?? "Unknown"}</span>
                  {acc?.institution ? (
                    <span className="block text-[10px] text-[var(--color-muted)]">
                      {acc.institution}
                    </span>
                  ) : null}
                </td>
                <td
                  className="max-w-[14rem] truncate px-2 py-1.5"
                  title={t.description}
                >
                  {t.description}
                  {suppressedIds.has(t.id) ||
                  isMonzoLeftToPayDescription(t.description) ? (
                    <Chip tone="warn" className="ml-1 align-middle">
                      Flex twin
                    </Chip>
                  ) : null}
                </td>
                <td className="px-2 py-1.5 align-top">
                  {isReadOnly ? (
                    <Chip tone="neutral">{t.category ?? "Other"}</Chip>
                  ) : (
                    <CategoryCombobox
                      value={t.category ?? "Other"}
                      options={categories}
                      compact
                      onChange={(next, meta) =>
                        onCategoryChange(t, next, meta)
                      }
                      onCreate={onCreateCategory}
                    />
                  )}
                </td>
                <td
                  className={cn(
                    "px-2 py-1.5 text-right tabular font-semibold",
                    t.amount >= 0 && "text-[var(--color-positive)]",
                  )}
                >
                  {gbp(t.amount, 2)}
                </td>
                {!isReadOnly ? (
                  <td className="px-2 py-1 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDelete(t)}
                    >
                      <span className="text-[var(--color-negative)]">Delete</span>
                    </Button>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

export function CashflowPager({
  page,
  pageCount,
  shown,
  total,
  onPage,
}: {
  page: number;
  pageCount: number;
  shown: number;
  total: number;
  onPage: (fn: (p: number) => number) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-[var(--color-muted)]">
        Page {page + 1} of {pageCount} · showing {shown} of {total}
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 0}
          onClick={() => onPage((p) => Math.max(0, p - 1))}
        >
          Previous page
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= pageCount - 1}
          onClick={() => onPage((p) => Math.min(pageCount - 1, p + 1))}
        >
          Next page
        </Button>
      </div>
    </div>
  );
}

export function createCategoryFromName(name: string) {
  return {
    id: newCategoryId(),
    name,
    kindOut: "discretionary" as const,
    kindIn: "income" as const,
    keywords: [] as string[],
  };
}