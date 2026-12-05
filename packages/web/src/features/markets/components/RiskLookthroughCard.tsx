/**
 * Risk surface — true concentration via trust look-through (e.g. NVDA via SMT).
 */

import { Link } from "react-router-dom";
import type { BookLookthroughSummary } from "@/features/markets/lib/bookLookthrough";
import { Card, CardHeader, Chip } from "@/shared/ui";
import { gbp, ratioPct } from "@/shared/format";

export function RiskLookthroughCard({
  summary,
}: {
  summary: BookLookthroughSummary;
}) {
  if (summary.parents.length === 0) {
    return (
      <Card className="mb-5">
        <CardHeader
          title="Look-through concentration"
          meta="Scottish Mortgage / Edinburgh Worldwide when held"
        />
        <p className="text-sm text-[var(--color-muted)]">
          No curated trust look-through on the open book yet. Hold SMT or EWI
          (or import them) to see underlying issuer exposure here.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mb-5 space-y-4">
      <CardHeader
        title="Look-through concentration"
        meta="Direct book + trust top holdings — educational snapshot"
      />
      <div className="flex flex-wrap gap-2">
        {summary.parents.map((p) => (
          <Link
            key={p.parentTicker}
            to={`/markets/holding/${encodeURIComponent(p.parentTicker)}`}
            className="inline-flex"
          >
            <Chip tone="accent">
              {p.parentTicker} · {gbp(p.parentValueGbp, 0)}
            </Chip>
          </Link>
        ))}
      </div>
      {summary.issuers.length > 0 ? (
        <ul className="space-y-2">
          {summary.issuers.slice(0, 8).map((row) => (
            <li
              key={row.issuer}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium text-[var(--color-ink)]">
                  {row.issuer}
                </span>
                {row.lookthroughShare > 0.5 ? (
                  <Chip tone="warn" className="ml-2">
                    Mostly via trusts
                  </Chip>
                ) : row.lookthroughGbp > 0 && row.directGbp > 0 ? (
                  <Chip tone="neutral" className="ml-2">
                    Direct + look-through
                  </Chip>
                ) : (
                  <Chip tone="neutral" className="ml-2">
                    Via trusts
                  </Chip>
                )}
              </div>
              <div className="shrink-0 text-right text-xs text-[var(--color-muted)] tabular">
                <span className="text-sm font-semibold text-[var(--color-ink)]">
                  {gbp(row.totalGbp, 0)}
                </span>
                <span className="ml-2">
                  LT {gbp(row.lookthroughGbp, 0)}
                  {row.directGbp > 0
                    ? ` · direct ${gbp(row.directGbp, 0)}`
                    : ""}
                  {row.lookthroughShare > 0
                    ? ` · ${ratioPct(row.lookthroughShare * 100, 0)} LT`
                    : ""}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-[var(--color-muted)]">
        Weights are curated factsheet-style snapshots, not live fund holdings.
      </p>
    </Card>
  );
}
