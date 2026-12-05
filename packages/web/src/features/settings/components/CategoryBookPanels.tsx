import type { CategoryBook, CategoryDef } from "@investment-tracker/core";
import { kindLabel } from "@/features/settings/components/CategoryEditForm";
import { usageHint } from "@/features/settings/components/CategoryMoveDialog";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  EmptyHint,
} from "@/shared/ui";

type CustomProps = {
  custom: CategoryDef[];
  transactions: { category?: string }[];
  isReadOnly: boolean;
  onEdit: (id: string) => void;
  onMerge: (id: string, name: string) => void;
  onDelete: (id: string, name: string) => void;
};

export function CustomCategoriesCard({
  custom,
  transactions,
  isReadOnly,
  onEdit,
  onMerge,
  onDelete,
}: CustomProps) {
  return (
    <Card className="mb-5">
      <CardHeader title="Your categories" meta={`${custom.length} custom`} />
      {custom.length === 0 ? (
        <EmptyHint>
          No custom categories yet. Add one for spending the built-in list does
          not cover.
        </EmptyHint>
      ) : (
        <ul className="divide-y divide-[var(--color-line)]">
          {custom.map((c) => {
            const txnN = usageHint(transactions, c.name);
            return (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold">{c.name}</span>
                  <span className="ml-2 text-xs text-[var(--color-muted)]">
                    money out: {kindLabel(c.kindOut)} · money in:{" "}
                    {kindLabel(c.kindIn)}
                    {txnN ? ` · ${txnN} txn${txnN === 1 ? "" : "s"}` : ""}
                  </span>
                  {c.keywords.length ? (
                    <p className="text-[11px] text-[var(--color-muted)]">
                      {c.keywords.join(", ")}
                    </p>
                  ) : null}
                </div>
                {!isReadOnly ? (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onEdit(c.id)}
                      aria-label={`Edit ${c.name}`}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onMerge(c.id, c.name)}
                      aria-label={`Merge ${c.name}`}
                    >
                      Merge
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[var(--color-negative)] hover:text-[var(--color-negative)]"
                      onClick={() => onDelete(c.id, c.name)}
                      aria-label={`Delete ${c.name}`}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

type OrphanProps = {
  orphans: { name: string; count: number }[];
  onTidy: (name: string) => void;
};

export function OrphanCategoriesCard({ orphans, onTidy }: OrphanProps) {
  if (orphans.length === 0) return null;
  return (
    <Card className="mb-5">
      <CardHeader
        title="Stray names on transactions"
        meta="Not in your category list — merge to tidy duplicates"
      />
      <ul className="divide-y divide-[var(--color-line)]">
        {orphans.map((o) => (
          <li
            key={o.name}
            className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
          >
            <div>
              <span className="font-semibold">{o.name}</span>
              <span className="ml-2 text-xs text-[var(--color-muted)]">
                {o.count} transaction{o.count === 1 ? "" : "s"}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onTidy(o.name)}
              aria-label={`Tidy ${o.name}`}
            >
              Merge into…
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

type LearnedProps = {
  book: CategoryBook;
  isReadOnly: boolean;
  onRemoveRule: (id: string) => void;
};

export function LearnedRulesCard({
  book,
  isReadOnly,
  onRemoveRule,
}: LearnedProps) {
  return (
    <Card className="mb-5">
      <CardHeader
        title="Learned rules"
        meta="Saved when you re-tag on Categories · checked first on import"
      />
      {book.learned.length === 0 ? (
        <EmptyHint>
          None yet. When you change a category on a transaction and confirm
          similar matches, a rule is saved here.
        </EmptyHint>
      ) : (
        <ul className="divide-y divide-[var(--color-line)]">
          {book.learned.map((lr) => (
            <li
              key={lr.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
            >
              <div>
                <Chip tone="accent">{lr.mode}</Chip>
                <span className="ml-2 font-medium">“{lr.pattern}”</span>
                <span className="ml-2 text-[var(--color-muted)]">
                  → {lr.category}
                </span>
                {lr.lastAppliedCount != null ? (
                  <span className="ml-2 text-[11px] text-[var(--color-muted)]">
                    last applied to {lr.lastAppliedCount} row
                    {lr.lastAppliedCount === 1 ? "" : "s"}
                  </span>
                ) : null}
              </div>
              {!isReadOnly ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-[var(--color-negative)] hover:text-[var(--color-negative)]"
                  onClick={() => onRemoveRule(lr.id)}
                  aria-label={`Remove rule ${lr.pattern}`}
                >
                  Remove rule
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type BuiltinProps = {
  builtins: CategoryDef[];
  isReadOnly: boolean;
  onEdit: (name: string) => void;
};

export function BuiltinCategoriesCard({
  builtins,
  isReadOnly,
  onEdit,
}: BuiltinProps) {
  return (
    <Card>
      <CardHeader
        title="Built-in categories"
        meta="Edit keywords · names stay fixed"
      />
      <ul className="divide-y divide-[var(--color-line)] max-h-[28rem] overflow-y-auto">
        {builtins.map((b) => (
          <li
            key={b.id}
            className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
          >
            <div className="min-w-0">
              <span className="font-medium">{b.name}</span>
              <p className="text-[11px] text-[var(--color-muted)] line-clamp-2">
                {b.keywords.slice(0, 12).join(", ")}
                {b.keywords.length > 12 ? "…" : ""}
              </p>
            </div>
            {!isReadOnly ? (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() => onEdit(b.name)}
                aria-label={`Edit keywords for ${b.name}`}
              >
                Edit keywords
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
