/** Lines the reader wasn't sure of: one tap to accept, or open to fix. They don't count until accepted. */

import type { TaxEntry } from "@investment-tracker/core";
import { Button, Card, CardHeader } from "@/shared/ui";
import { formatDateShort, gbpPrecise } from "@/shared/format";

export function CheckCard({
  waiting,
  readOnly,
  onAccept,
  onFix,
  onRemove,
}: {
  waiting: TaxEntry[];
  readOnly: boolean;
  onAccept: (e: TaxEntry) => void;
  onFix: (e: TaxEntry) => void;
  onRemove: (e: TaxEntry) => void;
}) {
  if (!waiting.length) return null;
  return (
    <Card className="mb-4 border-[var(--color-warn)]/40" data-testid="tax-check">
      <CardHeader title={`Check ${waiting.length === 1 ? "this" : `these ${waiting.length}`}`} meta="Not counted until you accept" />
      <ul className="divide-y divide-[var(--color-line)]">
        {waiting.map((e) => {
          const complete = !!e.stream && !!e.category;
          return (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-[var(--color-ink)]">
                  {e.description}{" "}
                  <span className="tabular font-semibold">
                    {e.kind === "income" ? "+" : ""}
                    {gbpPrecise(e.amount)}
                  </span>
                </p>
                <p className="text-xs text-[var(--color-muted)]">
                  {formatDateShort(e.date)} · {e.stream || "which stream?"} · {e.category || "which category?"}
                  {e.source ? ` · ${e.source}` : ""}
                </p>
                <p className="text-xs text-[var(--color-warn)]">Why: {e.check}</p>
              </div>
              {readOnly ? null : (
                <div className="flex gap-2">
                  {complete ? (
                    <Button size="sm" onClick={() => onAccept(e)}>
                      Accept
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={() => onFix(e)}>
                    Fix
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onRemove(e)} aria-label={`Remove ${e.description}`}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
