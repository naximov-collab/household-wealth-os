/**
 * Create Scout watches when a name is fully sold — A1 re-entry on full exit.
 */

import type { WatchCondition } from "@investment-tracker/engine";
import { currentDate } from "@investment-tracker/core";
import { lookupTicker } from "@investment-tracker/shared";
import { listClosedNames, type ClosedName } from "@/features/markets/lib/insightFills";
import {
  newWatchId,
  upsertWatchItem,
  type InsightsFile,
  type WatchItem,
} from "@/features/markets/lib/insightsStore";
import {
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import { tickerGroupKey } from "@/features/markets/lib/groupByTicker";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function closedNamesFromHoldings(holdings: TaggedHolding[]): ClosedName[] {
  const closed = listClosedNames(holdings, []);
  return closed.map((c) => {
    const lines = holdings.filter(
      (h) => !isOpenHolding(h) && tickerGroupKey(h.stock) === c.key,
    );
    const sells = lines.reduce((s, h) => s + h.sellsQty, 0);
    const proceeds = lines.reduce((s, h) => s + h.totalProceeds, 0);
    const avgSell = sells > 0 ? proceeds / sells : null;
    return {
      ...c,
      lastSellPriceGbp: c.lastSellPriceGbp ?? avgSell,
    };
  });
}

export function reentryWatchFromClosed(closed: ClosedName): WatchItem | null {
  const symbol =
    closed.ticker ?? lookupTicker(closed.stock)?.ticker ?? null;
  if (!symbol) return null;
  const sellPx = closed.lastSellPriceGbp;
  const conditions: WatchCondition[] =
    sellPx != null && sellPx > 0
      ? [{ kind: "price-below", value: round2(sellPx * 0.95) }]
      : [{ kind: "drawdown-at-least", value: 0.2 }];
  const notedAt = currentDate();
  return {
    id: `reentry:${symbol.toUpperCase()}`,
    label: closed.stock,
    symbol: symbol.toUpperCase(),
    notedAt,
    why: `Re-entry after full exit${
      closed.lastSellDate ? ` (${closed.lastSellDate})` : ""
    }`,
    conditions,
    exitRef: {
      stock: closed.stock,
      lastSellDate: closed.lastSellDate ?? undefined,
      lastSellPriceGbp: sellPx,
    },
    updatedAt: new Date().toISOString(),
  };
}

/** Add missing re-entry watches; never overwrite a watch the household edited. */
export function upsertReentryWatches(
  file: InsightsFile,
  closed: ClosedName[],
): InsightsFile {
  let next = file;
  for (const c of closed) {
    const item = reentryWatchFromClosed(c);
    if (!item) continue;
    const existing = next.watchlist.find(
      (w) =>
        w.symbol.toUpperCase() === item.symbol.toUpperCase() &&
        Boolean(w.exitRef),
    );
    if (existing) continue;
    const scoutRow = next.watchlist.find(
      (w) => w.symbol.toUpperCase() === item.symbol.toUpperCase(),
    );
    if (scoutRow) {
      next = upsertWatchItem(next, {
        ...scoutRow,
        exitRef: item.exitRef,
        why: scoutRow.why || item.why,
        conditions:
          scoutRow.conditions && scoutRow.conditions.length > 0
            ? scoutRow.conditions
            : item.conditions,
      });
      continue;
    }
    next = upsertWatchItem(next, { ...item, id: newWatchId() });
  }
  return next;
}
