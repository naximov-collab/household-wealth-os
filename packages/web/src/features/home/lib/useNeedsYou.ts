/**
 * The single list of what needs the household — used by Today's "Needs you"
 * card and by the Today tab badge, so the number on the tab is the length of
 * the list you see. Coach, Risk and the Watchlist link here instead of
 * repeating it.
 *
 * Order: phone alerts that have not been opened, then this week's ranked queue
 * (watch checks passed, results due, cash to deploy), then household flags.
 */

import type { HouseholdAlert } from "@investment-tracker/core";
import { computeHouseholdAlerts } from "@/features/home/lib/householdAlerts";
import { useHouseholdPicture } from "@/features/home/lib/useHouseholdPicture";
import { useUnreadServerAlerts } from "@/features/home/lib/serverAlertsStore";
import { employerExposure } from "@/features/markets/lib/tradeRecord";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import type { FiredAlert } from "@/features/settings/lib/phoneAlerts";
import { useTax } from "@/features/tax/state/TaxContext";
import { useWealth } from "@/features/wealth/WealthContext";

type NeedsYou = {
  serverAlerts: FiredAlert[];
  householdAlerts: HouseholdAlert[];
  /** What the badge shows: unopened alerts + high/medium flags (low flags wait on Today). */
  count: number;
};

/** Pure count rule, for tests. */
export function needsYouCount(n: Omit<NeedsYou, "count">): number {
  return (
    n.serverAlerts.length +
    n.householdAlerts.filter((a) => a.severity === "high" || a.severity === "medium").length
  );
}

export function useNeedsYou(): NeedsYou {
  const p = useHouseholdPicture();
  const { equityGrants, privateHoldings, equityLines } = useWealth();
  const { inputs: tax } = useTax();
  const { openHoldings, marketValueOf } = usePortfolio();
  const serverAlerts = useUnreadServerAlerts(!p.isDemo && import.meta.env.PROD);

  const liquid = p.liveLines
    .filter((l) => ["markets", "cashflow", "crypto"].includes(l.moduleId))
    .reduce((s, l) => s + l.assetValue.amount, 0);
  const exposure = employerExposure({
    holdings: openHoldings,
    marketValueOf,
    equitySchemeValue: equityLines.reduce((s, l) => s + Math.max(0, l.assetValue.amount), 0),
    liquidNetWorth: liquid,
  });
  const householdAlerts = computeHouseholdAlerts({
    asOf: p.asOf,
    cashBook: p.cashBook,
    equityGrants,
    privateHoldings,
    tax,
    snapshot: p.snapshot,
    liquidNetWorth: liquid || undefined,
    employerConcentrationPct: exposure.pctOfLiquid ?? undefined,
  });
  const base = { serverAlerts, householdAlerts };
  return { ...base, count: needsYouCount(base) };
}
