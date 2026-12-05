/** Markets overview hero: household (or owner) value, P&L chips, per-owner tiles. */

import { Card, Chip, Money } from "@/shared/ui";
import { pricesFreshness } from "@/shared/priceStampCopy";
import { gbp, pct } from "@/shared/format";

export function OverviewHeroCard({
  label,
  heroValue,
  unrealised,
  unrealisedPct,
  realised,
  openLines,
  pricesAsOf,
  alexValue,
  samValue,
  plain = false,
}: {
  label: string;
  heroValue: number;
  unrealised: number | null;
  unrealisedPct: number | null;
  realised: number;
  openLines: number;
  pricesAsOf: string | null | undefined;
  alexValue: number;
  samValue: number;
  /** Simpler layout: gain in plain words, no realised chip, holdings counted by company. */
  plain?: boolean;
}) {
  return (
    <Card className="mb-[var(--space-section)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--color-muted)]">
            {label}
          </p>
          <div className="mt-1.5">
            <Money value={heroValue} size="hero" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {unrealised != null && unrealisedPct != null ? (
              <Chip tone={unrealised >= 0 ? "positive" : "negative"}>
                {plain
                  ? `${unrealised >= 0 ? "Up" : "Down"} ${gbp(Math.abs(unrealised), 0)} (${pct(unrealisedPct)}) on what you paid`
                  : `Unrealised ${pct(unrealisedPct)} · ${gbp(unrealised, 0)}`}
              </Chip>
            ) : (
              <Chip tone="warn">Prices not loaded yet</Chip>
            )}
            {plain ? null : <Chip tone="accent">Realised {gbp(realised, 0)}</Chip>}
            <Chip>
              {openLines} {plain ? "holding" : "open position"}
              {openLines === 1 ? "" : "s"}
            </Chip>
            {pricesAsOf ? (
              <Chip tone={pricesFreshness(pricesAsOf).stale ? "warn" : "neutral"}>
                {pricesFreshness(pricesAsOf).text}
              </Chip>
            ) : null}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:min-w-[280px]">
          <div className="rounded-[var(--radius-md)] bg-[var(--color-wash-info)] px-3.5 py-2.5 ring-1 ring-[var(--color-info)]/15">
            <p className="text-xs font-medium text-[var(--color-muted)]">Alex</p>
            <p className="mt-0.5 text-lg font-semibold tabular tracking-tight">
              {gbp(alexValue, 0)}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-[var(--color-wash-accent)] px-3.5 py-2.5 ring-1 ring-[var(--color-accent)]/15">
            <p className="text-xs font-medium text-[var(--color-muted)]">Sam</p>
            <p className="mt-0.5 text-lg font-semibold tabular tracking-tight">
              {gbp(samValue, 0)}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
