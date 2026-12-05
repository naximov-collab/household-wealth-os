/**
 * Holding fact look-through — top underlying weights for SMT / EWI trusts.
 */

import type { ParentLookthrough } from "@/features/markets/lib/bookLookthrough";
import { Card, CardHeader, Chip } from "@/shared/ui";
import { gbp, ratioPct } from "@/shared/format";

export function HoldingLookthroughCard({
  lookthrough,
}: {
  lookthrough: ParentLookthrough;
}) {
  const { fund, slices, parentValueGbp } = lookthrough;
  return (
    <Card className="space-y-3">
      <CardHeader
        title="Look-through"
        meta={`Factsheet-style snapshot · ${fund.asOf}`}
      />
      <p className="text-xs text-[var(--color-muted)]">{fund.sourceNote}</p>
      <p className="text-xs text-[var(--color-muted)]">
        Expanding {gbp(parentValueGbp, 0)} of {fund.parentTicker} into top
        holdings (cash / other not shown).
      </p>
      <ul className="space-y-2">
        {slices.map((s) => (
          <li
            key={s.underlying}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <div className="min-w-0">
              <span className="font-medium text-[var(--color-ink)]">
                {s.name}
              </span>
              <span className="ml-1.5 text-xs text-[var(--color-muted)]">
                {s.underlying}
              </span>
              {s.theme ? (
                <Chip tone="neutral" className="ml-2 capitalize">
                  {s.theme}
                </Chip>
              ) : null}
            </div>
            <div className="shrink-0 text-right tabular">
              <span className="font-semibold">{gbp(s.valueGbp, 0)}</span>
              <span className="ml-2 text-xs text-[var(--color-muted)]">
                {ratioPct(s.weightInParent * 100, 1)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--color-muted)]">
        Educational weights — refresh from the public factsheet periodically.
      </p>
    </Card>
  );
}
