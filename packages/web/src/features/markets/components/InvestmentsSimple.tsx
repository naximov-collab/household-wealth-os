/**
 * Simpler layout: the Investments page answers one question — what do we own,
 * and what is it worth today? One value, the account split in one line, then
 * every holding (Portfolio's list, by company first). Returns, sales and
 * contribution live on Performance.
 */

import type { ReactNode } from "react";
import { SectionTabs } from "@/shell/SectionTabs";
import { OverviewHeroCard } from "@/features/markets/components/OverviewHeroCard";
import { accountSplit, concentration } from "@/features/markets/lib/accountSplit";
import { groupHoldingRowsByTicker } from "@/features/markets/lib/groupByTicker";
import { Link } from "react-router-dom";
import type { HoldingDisplayRow } from "@/features/markets/lib/groupByTicker";
import { PortfolioPage } from "@/features/markets/pages/Portfolio";
import type { OwnerFilter } from "@/features/markets/state/PortfolioContext";
import type { PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";
import { OwnerFilterBar } from "@/shared/OwnerFilterBar";
import { PageHeader } from "@/shared/ui";
import { gbp } from "@/shared/format";

export function InvestmentsSimple({
  snapshot,
  rows,
  companies,
  heroValue,
  unrealised,
  unrealisedPct,
  pricesAsOf,
  alexValue,
  samValue,
  ownerFilter,
  setOwnerFilter,
  meta,
  actions,
}: {
  snapshot: PortfolioSnapshot;
  rows: HoldingDisplayRow[];
  companies: number;
  heroValue: number;
  unrealised: number | null;
  unrealisedPct: number | null;
  pricesAsOf: string | null | undefined;
  alexValue: number;
  samValue: number;
  ownerFilter: OwnerFilter;
  setOwnerFilter: (f: OwnerFilter) => void;
  meta: ReactNode;
  actions: ReactNode;
}) {
  const split = accountSplit(rows);
  const spread = concentration(groupHoldingRowsByTicker(rows));
  return (
    <div>
      <PageHeader title="Investments" meta={meta} actions={actions} />
      <SectionTabs section="wealth" />
      <OwnerFilterBar value={ownerFilter} onChange={setOwnerFilter} sources={snapshot.sources} />
      <OverviewHeroCard
        plain
        label="Value today"
        heroValue={heroValue}
        unrealised={unrealised}
        unrealisedPct={unrealisedPct}
        realised={0}
        openLines={companies}
        pricesAsOf={pricesAsOf}
        alexValue={alexValue}
        samValue={samValue}
      />
      {split.length > 1 ? (
        <p className="-mt-2 mb-4 text-xs text-[var(--color-muted)]" data-testid="account-split">
          {split.map((s, i) => (
            <span key={s.label}>
              {i > 0 ? " · " : ""}
              {s.label} <span className="tabular">{gbp(s.amount, 0)}</span> ({Math.round(s.weight * 100)}%)
            </span>
          ))}
        </p>
      ) : null}
      {spread ? (
        <p className="-mt-2 mb-4 text-xs text-[var(--color-muted)]" data-testid="concentration">
          Spread: behaves like about <span className="tabular">{Math.max(1, Math.round(spread.effective))}</span> equal
          holdings · {spread.biggest.name} is {Math.round(spread.biggest.weight * 100)}% of it ·{" "}
          <Link to="/risk" className="font-semibold text-[var(--color-accent)] hover:underline">
            Risk →
          </Link>
        </p>
      ) : null}
      <PortfolioPage embedded />
    </div>
  );
}
