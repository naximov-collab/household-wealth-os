import type { BookRiskSummary } from "@/features/markets/lib/bookRisk";
import { Card, CardHeader, Chip } from "@/shared/ui";
import { ratioPct } from "@/shared/format";

/** Vol / beta / correlation cluster cards for Risk. */
export function RiskClusterCards({
  summary,
}: {
  summary: BookRiskSummary | null;
}) {
  if (!summary) return null;
  return (
    <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Book risk"
          meta="Annualised vol and beta from daily prices on open names"
        />
        {summary.nameCount < 2 ? (
          <p className="text-sm text-[var(--color-muted)]">
            Need daily prices on at least two open names to estimate book vol and
            beta.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Chip tone="neutral">
                Vol{" "}
                {summary.annualisedVol == null
                  ? "—"
                  : ratioPct(summary.annualisedVol * 100, 0)}
              </Chip>
              <Chip tone="accent">
                β vs {summary.benchmarkSymbol}{" "}
                {summary.betaVsBenchmark == null
                  ? "—"
                  : summary.betaVsBenchmark.toFixed(2)}
              </Chip>
              <Chip tone="neutral">{summary.nameCount} names</Chip>
            </div>
            <p className="text-xs text-[var(--color-muted)]">
              Educational estimate from overlapping daily returns — not a VaR
              or stress test. Use Plan → Stress for shocks.
            </p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Correlation clusters"
          meta="Names that tend to move together (corr ≥ 0.7)"
        />
        {summary.clusters.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            No tight clusters yet — either the book is diversified on daily prices,
            or more history is still loading.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {summary.clusters.slice(0, 4).map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-baseline justify-between gap-2"
              >
                <span className="font-medium">{c.symbols.join(" · ")}</span>
                <span className="text-xs text-[var(--color-muted)] tabular">
                  avg corr {c.avgCorr.toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
