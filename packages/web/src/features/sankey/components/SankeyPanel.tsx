/**
 * Sankey sheet + diagram — embedded as a Categories view (R1b fold).
 */

import { useMemo } from "react";
import { SankeyDiagram } from "@/features/sankey/components/SankeyDiagram";
import { SankeyTable } from "@/features/sankey/components/SankeyTable";
import { SankeyViewsMenu } from "@/features/sankey/components/SankeyViewsMenu";
import { summarise } from "@/features/sankey/lib/sankeyModel";
import { useSankeyViews } from "@/features/sankey/lib/sankeyStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { IconCoin, IconFlow, IconWallet } from "@/shared/icons";
import {
  Chip,
  MetricCard,
  MetricStrip,
  Money,
} from "@/shared/ui";

function leftoverTone(v: number) {
  return v < 0 ? "negative" : "positive";
}

export function SankeyPanel() {
  const { isDemo } = useAppMode();
  const views = useSankeyViews(isDemo);
  const { bag, setBag, activeView, dirty } = views;
  const summary = useMemo(() => summarise(bag), [bag]);

  return (
    <div className="min-w-0" data-sankey-panel="1">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            Monthly flow
          </h2>
          <p className="mt-0.5 text-sm text-[var(--color-muted)]">
            How income becomes spending. Edit the sheet and the diagram follows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDemo ? <Chip tone="warn">Demo</Chip> : <Chip tone="accent">Live</Chip>}
          <Chip tone="neutral">
            <span data-sankey-active-view={activeView.id}>
              {activeView.name}
              {dirty ? " · unsaved" : ""}
            </span>
          </Chip>
          <SankeyViewsMenu api={views} isDemo={isDemo} />
        </div>
      </div>

      <p className="mb-3 text-xs text-[var(--color-muted)] md:hidden">
        The diagram is on a wider screen. Cash pays only cash expenses.
      </p>

      <MetricStrip className="mb-4" cols={3}>
        <MetricCard
          label="Joint leftover /mo"
          value={<Money value={summary.joint.leftoverMonthly} size="lg" signed />}
          iconTone={leftoverTone(summary.joint.leftoverMonthly)}
          icon={<IconWallet size={16} />}
        />
        <MetricCard
          label="Cash leftover /mo"
          value={<Money value={summary.cash.leftoverMonthly} size="lg" signed />}
          iconTone={leftoverTone(summary.cash.leftoverMonthly)}
          icon={<IconCoin size={16} />}
        />
        <MetricCard
          label="Household leftover /mo"
          value={<Money value={summary.householdLeftover} size="lg" signed />}
          iconTone={leftoverTone(summary.householdLeftover)}
          icon={<IconFlow size={16} />}
        />
      </MetricStrip>

      <div className="hidden md:block">
        <SankeyDiagram bag={bag} />
        <p className="mt-2 mb-6 text-xs text-[var(--color-muted)]">
          Salary and lets go through pension and tax, then both nets meet in the
          joint account. Cash is untaxed, reduced as on the sheet, and pays only
          cash expenses.
        </p>
      </div>

      <SankeyTable bag={bag} summary={summary} setBag={setBag} />
    </div>
  );
}
