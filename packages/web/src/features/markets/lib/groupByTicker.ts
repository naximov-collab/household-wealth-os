/**
 * Group open market holdings by ticker (or stock name), merging ISA/SIPP
 * (and owners when viewing the household book).
 */

import { lookupTicker } from "@investment-tracker/shared";
import type { ContributionRow } from "@investment-tracker/engine";
import type { OwnerTag } from "@/features/markets/lib/portfolioTypes";

export type HoldingDisplayRow = {
  key: string;
  /** Primary display symbol/name */
  stock: string;
  /** Full HL stock name when known */
  stockName: string;
  /** Yahoo ticker if mapped */
  ticker: string;
  owners: OwnerTag[];
  accounts: string[];
  heldCost: number;
  heldQty: number;
  marketValue: number | null;
  unrealised: number | null;
  realizedPnl: number;
  /** For ungrouped mode: single owner/account */
  owner: OwnerTag;
  account: string;
};

/** Stable group key: prefer Yahoo ticker, else stock name. */
export function tickerGroupKey(stockName: string): string {
  const t = lookupTicker(stockName)?.ticker;
  if (t && t !== "—") return t;
  return stockName.trim();
}

export function groupHoldingRowsByTicker(
  rows: HoldingDisplayRow[],
): HoldingDisplayRow[] {
  const byKey = new Map<string, HoldingDisplayRow>();
  for (const h of rows) {
    const key = tickerGroupKey(h.stockName);
    const existing = byKey.get(key);
    if (!existing) {
      // Display full company name (same as By account, without owner suffix)
      byKey.set(key, {
        ...h,
        key,
        stock: h.stockName,
        ticker: lookupTicker(h.stockName)?.ticker ?? key,
        owners: [...h.owners],
        accounts: [...h.accounts],
      });
      continue;
    }
    byKey.set(key, {
      ...existing,
      owners: [...new Set([...existing.owners, ...h.owners])],
      accounts: [...new Set([...existing.accounts, ...h.accounts])],
      heldCost: existing.heldCost + h.heldCost,
      heldQty: existing.heldQty + h.heldQty,
      realizedPnl: existing.realizedPnl + h.realizedPnl,
      // An unpriced line joins at cost (as everywhere else), not at £0
      marketValue:
        existing.marketValue != null || h.marketValue != null
          ? (existing.marketValue ?? existing.heldCost) +
            (h.marketValue ?? h.heldCost)
          : null,
      unrealised: null, // recompute below
      // Keep first full company name as display label
      stock: existing.stock,
      stockName: existing.stockName,
    });
  }
  return [...byKey.values()].map((r) => ({
    ...r,
    unrealised:
      r.marketValue != null ? r.marketValue - r.heldCost : null,
  }));
}

/** Strip " (Owner)" suffix from engine allocation labels. */
export function stockNameFromHoldingLabel(label: string): string {
  return label.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/** Merge contribution rows that share the same ticker/stock name. */
export function groupContributionsByTicker(
  rows: ContributionRow[],
): ContributionRow[] {
  const byKey = new Map<string, ContributionRow>();
  for (const r of rows) {
    // label is stock name; may include " (Owner)" in some paths
    const stockName = stockNameFromHoldingLabel(r.label);
    const key = tickerGroupKey(stockName);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...r,
        key,
        label: stockName,
        owner: undefined,
        account: "ALL",
      });
      continue;
    }
    byKey.set(key, {
      ...existing,
      realizedPnl: existing.realizedPnl + r.realizedPnl,
      unrealisedPnl: existing.unrealisedPnl + r.unrealisedPnl,
      totalContribution: existing.totalContribution + r.totalContribution,
      marketValue: existing.marketValue + r.marketValue,
      heldCost: existing.heldCost + r.heldCost,
    });
  }
  const list = [...byKey.values()];
  const totalMv = list.reduce((s, r) => s + Math.max(r.marketValue, 0), 0);
  return list
    .map((r) => ({
      ...r,
      weight: totalMv > 0 ? Math.max(r.marketValue, 0) / totalMv : 0,
    }))
    .sort((a, b) => b.totalContribution - a.totalContribution);
}
