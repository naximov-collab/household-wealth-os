/**
 * Expand open trust holdings through curated look-through funds.
 */

import {
  expandLookthrough,
  findLookthroughFund,
  mergeIssuerExposures,
  type IssuerExposureRow,
  type LookthroughFund,
  type LookthroughSlice,
} from "@investment-tracker/engine";
import { lookupTicker } from "@investment-tracker/shared";
import {
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import { LOOKTHROUGH_FUNDS } from "@/features/markets/lib/lookthroughFixture";

export type ParentLookthrough = {
  parentTicker: string;
  parentName: string;
  parentValueGbp: number;
  fund: LookthroughFund;
  slices: LookthroughSlice[];
};

export type BookLookthroughSummary = {
  parents: ParentLookthrough[];
  /** Top underlying issuers after merging direct book + look-through. */
  issuers: IssuerExposureRow[];
};

export function buildBookLookthrough(args: {
  holdings: TaggedHolding[];
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  funds?: LookthroughFund[];
}): BookLookthroughSummary {
  const funds = args.funds ?? LOOKTHROUGH_FUNDS;
  const open = args.holdings.filter(isOpenHolding);
  const parents: ParentLookthrough[] = [];
  const directByIssuer = new Map<string, number>();
  const lookthroughRows: Array<{ issuer: string; valueGbp: number }> = [];

  for (const h of open) {
    const ticker = lookupTicker(h.stock)?.ticker ?? null;
    const mv = args.marketValueOf(h.owner, h.account, h.stock);
    const value = mv != null && mv > 0 ? mv : Math.max(0, h.heldCost);
    if (!(value > 0)) continue;

    const key = (ticker ?? h.stock).trim().toUpperCase();
    directByIssuer.set(key, (directByIssuer.get(key) ?? 0) + value);

    if (!ticker) continue;
    const fund = findLookthroughFund(funds, ticker, h.stock);
    if (!fund) continue;
    const slices = expandLookthrough(value, fund);
    if (slices.length === 0) continue;
    parents.push({
      parentTicker: fund.parentTicker,
      parentName: h.stock,
      parentValueGbp: value,
      fund,
      slices,
    });
    for (const s of slices) {
      lookthroughRows.push({ issuer: s.underlying, valueGbp: s.valueGbp });
    }
  }

  // Collapse duplicate parents (same trust across accounts)
  const collapsed = new Map<string, ParentLookthrough>();
  for (const p of parents) {
    const existing = collapsed.get(p.parentTicker);
    if (!existing) {
      collapsed.set(p.parentTicker, p);
      continue;
    }
    const combinedValue = existing.parentValueGbp + p.parentValueGbp;
    collapsed.set(p.parentTicker, {
      ...existing,
      parentValueGbp: combinedValue,
      slices: expandLookthrough(combinedValue, existing.fund),
    });
  }

  const direct = [...directByIssuer.entries()].map(([issuer, valueGbp]) => ({
    issuer,
    valueGbp,
  }));
  const issuers = mergeIssuerExposures(direct, lookthroughRows).filter(
    (r) => r.lookthroughGbp > 0,
  );

  return {
    parents: [...collapsed.values()].sort(
      (a, b) => b.parentValueGbp - a.parentValueGbp,
    ),
    issuers: issuers.slice(0, 12),
  };
}

/** Single-symbol look-through for the Holding page. */
export function holdingLookthrough(
  symbol: string,
  parentValueGbp: number,
  parentName?: string,
  funds: LookthroughFund[] = LOOKTHROUGH_FUNDS,
): ParentLookthrough | null {
  const fund = findLookthroughFund(funds, symbol, parentName);
  if (!fund || !(parentValueGbp > 0)) return null;
  const slices = expandLookthrough(parentValueGbp, fund);
  if (slices.length === 0) return null;
  return {
    parentTicker: fund.parentTicker,
    parentName: parentName ?? fund.parentTicker,
    parentValueGbp,
    fund,
    slices,
  };
}
