import type { ContributionRow } from "@investment-tracker/engine";
import { CHART_COLOR } from "@/shared/chartTokens";
import { Link } from "react-router-dom";
import { gbp } from "@/shared/format";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import { stockNameFromHoldingLabel } from "@/features/markets/lib/groupByTicker";

/** The holding page for a row: its ticker, else the stock name (the page matches either). */
function holdingHref(label: string): string {
  const stock = stockNameFromHoldingLabel(label);
  const key = resolveHoldingTickerMeta(stock, null)?.ticker ?? stock;
  return `/markets/holding/${encodeURIComponent(key)}`;
}

/** Horizontal bar chart for contribution (realised + unrealised). */
export function ContributionBars({
  rows,
  maxRows = 8,
}: {
  rows: ContributionRow[];
  maxRows?: number;
}) {
  const slice = rows.slice(0, maxRows);
  if (slice.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted)]">No holdings to rank.</p>
    );
  }

  const maxAbs = Math.max(
    ...slice.map((r) => Math.abs(r.totalContribution)),
    1,
  );

  return (
    <ul className="space-y-2.5">
      {slice.map((r) => {
        const pct = (Math.abs(r.totalContribution) / maxAbs) * 100;
        const positive = r.totalContribution >= 0;
        return (
          <li key={r.key}>
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[13px]">
              <Link
                to={holdingHref(r.label)}
                className="min-w-0 truncate font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] hover:underline"
                title={`Open ${r.label}`}
              >
                {r.label}
                {r.owner ? (
                  <span className="ml-1 text-[11px] font-normal text-[var(--color-muted)]">
                    {r.owner}
                  </span>
                ) : null}
              </Link>
              <span
                className={`shrink-0 tabular text-[11px] font-semibold ${
                  positive
                    ? "text-[var(--color-positive)]"
                    : "text-[var(--color-negative)]"
                }`}
              >
                {positive ? "+" : ""}
                {gbp(r.totalContribution, 0)}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(pct, 2)}%`,
                  background: positive ? CHART_COLOR.gain : CHART_COLOR.loss,
                }}
              />
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--color-muted)]">
              Unrealised {gbp(r.unrealisedPnl, 0)} · Realised{" "}
              {gbp(r.realizedPnl, 0)} · {(r.weight * 100).toFixed(0)}% of value
            </p>
          </li>
        );
      })}
    </ul>
  );
}
