/** Each stream's income, expenses and net for the year; opens to its entries by category. */

import type { StreamTotal, TaxEntry } from "@investment-tracker/core";
import { Button, Card, CardHeader } from "@/shared/ui";
import { formatDateShort, gbpPrecise } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import type { PersonId } from "@investment-tracker/core";

function owners(t: StreamTotal): string {
  const parts = Object.entries(t.stream.owners)
    .filter(([, share]) => (share ?? 0) > 0)
    .map(([p, share]) => `${personLabel(p as PersonId)} ${Math.round((share ?? 0) * 100)}%`);
  return parts.join(", ");
}

function byCategory(entries: TaxEntry[]) {
  const map = new Map<string, number>();
  for (const e of entries) map.set(`${e.kind}|${e.category}`, (map.get(`${e.kind}|${e.category}`) ?? 0) + e.amount);
  return [...map.entries()].map(([k, v]) => {
    const [kind, category] = k.split("|");
    return { kind, category, total: v };
  });
}

export function StreamsCard({
  totals,
  entries,
  readOnly,
  onOpen,
  onAdd,
}: {
  totals: StreamTotal[];
  entries: TaxEntry[];
  readOnly: boolean;
  onOpen: (e: TaxEntry) => void;
  onAdd: () => void;
}) {
  return (
    <Card padding={false} className="mb-4 overflow-hidden">
      <div className="px-3.5 pt-3 sm:px-4">
        <CardHeader
          title="What to enter, by stream"
          meta="Tax years run 6 April to 5 April"
          action={
            readOnly ? undefined : (
              <Button size="sm" variant="secondary" onClick={onAdd}>
                Add by hand
              </Button>
            )
          }
        />
      </div>
      <div className="divide-y divide-[var(--color-line)] border-t border-[var(--color-line)]">
        {totals.map((t) => {
          const mine = entries.filter((e) => e.stream === t.stream.name).sort((a, b) => (a.date < b.date ? 1 : -1));
          return (
            <details key={t.stream.name} className="group" data-testid="tax-stream">
              <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-sm sm:px-4">
                <span className="font-semibold text-[var(--color-ink)]">{t.stream.name}</span>
                <span className="text-xs text-[var(--color-muted)]">{owners(t)}</span>
                <span className="ml-auto text-xs tabular text-[var(--color-ink-secondary)]">
                  In {gbpPrecise(t.income)} · out {gbpPrecise(t.expenses)} ·{" "}
                  <span className="font-semibold text-[var(--color-ink)]">net {gbpPrecise(t.net)}</span> · {t.count}
                </span>
              </summary>
              <div className="space-y-3 px-3.5 pb-3 sm:px-4">
                {t.stream.where ? <p className="text-xs text-[var(--color-muted)]">{t.stream.where}</p> : null}
                {mine.length ? (
                  <>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {byCategory(mine).map((c) => (
                        <li key={`${c.kind}${c.category}`} className="text-[var(--color-ink-secondary)]">
                          {c.category} <span className="tabular font-semibold">{gbpPrecise(c.total)}</span>
                        </li>
                      ))}
                    </ul>
                    <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)]">
                      {mine.map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => onOpen(e)}
                            className="flex w-full min-h-11 items-start gap-3 px-3 py-2 text-left text-sm hover:bg-[var(--color-surface-muted)] disabled:cursor-default"
                          >
                            <span className="w-16 shrink-0 text-xs text-[var(--color-muted)]">{formatDateShort(e.date)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[var(--color-ink)]">{e.description}</span>
                              <span className="block text-xs text-[var(--color-muted)]">
                                {e.category}
                                {e.source ? ` · ${e.source}` : ""}
                              </span>
                            </span>
                            <span className={`shrink-0 tabular font-semibold ${e.kind === "income" ? "text-[var(--color-positive)]" : "text-[var(--color-ink)]"}`}>
                              {e.kind === "income" ? "+" : "−"}
                              {gbpPrecise(Math.abs(e.amount)).replace(/^-/, "")}
                              {e.amount < 0 ? " credit" : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-xs text-[var(--color-muted)]">Nothing recorded for this stream this year.</p>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </Card>
  );
}
