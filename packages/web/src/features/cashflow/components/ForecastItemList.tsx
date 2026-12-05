import {
  isBankRecurringItem,
  type CashflowItem,
} from "@investment-tracker/core";
import { describeCashflowItem } from "@/features/cashflow/lib/cashflowForm";
import { cn, gbp } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import { Button, EmptyHint } from "@/shared/ui";

export function ForecastItemList({
  items,
  empty,
  readOnly,
  onEdit,
  onDelete,
}: {
  items: CashflowItem[];
  empty: string;
  readOnly: boolean;
  onEdit: (item: CashflowItem) => void;
  onDelete: (item: CashflowItem) => void;
}) {
  if (items.length === 0) {
    return <EmptyHint>{empty}</EmptyHint>;
  }
  return (
    <ul className="divide-y divide-[var(--color-line)]">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
        >
          <div className="min-w-0">
            <span className="font-medium">{item.label}</span>
            <span className="ml-2 text-xs text-[var(--color-muted)]">
              {personLabel(item.person)} · {describeCashflowItem(item)}
              {item.category ? ` · ${item.category}` : ""}
            </span>
            {isBankRecurringItem(item) ? (
              <p className="text-[11px] text-[var(--color-muted)]">
                Recurring in your statements
              </p>
            ) : item.notes ? (
              <p className="text-[11px] text-[var(--color-muted)]">
                {item.notes}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <span
              className={cn(
                "mr-1 tabular font-semibold",
                item.kind === "income"
                  ? "text-[var(--color-positive)]"
                  : "text-[var(--color-ink)]",
              )}
            >
              {item.kind === "income" ? "+" : "−"}
              {gbp(item.amount, 0)}
            </span>
            {!readOnly ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => onEdit(item)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onDelete(item)}
                >
                  <span className="text-[var(--color-negative)]">Delete</span>
                </Button>
              </>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
