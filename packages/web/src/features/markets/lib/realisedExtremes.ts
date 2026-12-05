/**
 * Best and worst fully sold holding for an owner view, shown on Performance.
 */

import { isOpenHolding, type TaggedHolding } from "@/features/markets/lib/portfolioTypes";

export function realisedExtremes(
  holdings: TaggedHolding[],
  ownerFilter: string,
): { best: TaggedHolding | undefined; worst: TaggedHolding | undefined } {
  const closed = holdings
    .filter((h) => !isOpenHolding(h) && Math.abs(h.realizedPnl) > 0.01)
    .filter((h) => ownerFilter === "ALL" || h.owner === ownerFilter)
    .sort((a, b) => b.realizedPnl - a.realizedPnl);
  return { best: closed[0], worst: closed[closed.length - 1] };
}
