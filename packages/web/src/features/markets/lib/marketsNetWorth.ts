/**
 * Bridge existing markets portfolio → core NetWorthLine[] (no throwaway of HL work).
 */

import { gbp, type NetWorthLine } from "@investment-tracker/core";
import type { PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";
import { isOpenHolding } from "@/features/markets/lib/portfolioTypes";

function personFromOwner(owner: string): NetWorthLine["person"] {
  if (owner === "Sam") return "sam";
  if (owner === "Alex") return "alex";
  return "joint";
}

/**
 * One line per owner open book, using market value when available else cost.
 */
export function marketsLinesFromSnapshot(
  snapshot: PortfolioSnapshot | null,
  marketValueByKey: (owner: string, account: string, stock: string) => number | null,
  asOf: string,
): NetWorthLine[] {
  if (!snapshot) return [];

  const open = snapshot.holdings.filter(isOpenHolding);
  const byOwner = new Map<string, { cost: number; market: number; hasMv: boolean }>();

  for (const h of open) {
    const cur = byOwner.get(h.owner) ?? { cost: 0, market: 0, hasMv: false };
    cur.cost += h.heldCost;
    const mv = marketValueByKey(h.owner, h.account, h.stock);
    if (mv != null) {
      cur.market += mv;
      cur.hasMv = true;
    } else {
      cur.market += h.heldCost;
    }
    byOwner.set(h.owner, cur);
  }

  const lines: NetWorthLine[] = [];
  for (const [owner, totals] of byOwner) {
    const amount = totals.hasMv ? totals.market : totals.cost;
    lines.push({
      id: `markets-${owner.toLowerCase()}`,
      moduleId: "markets",
      label: `HL ISA + SIPP (${owner})`,
      person: personFromOwner(owner),
      assetValue: gbp(amount),
      liabilityValue: gbp(0),
      liquidity: "daily",
      asOf,
      confidence: totals.hasMv ? "high" : "medium",
    });
  }
  return lines;
}
