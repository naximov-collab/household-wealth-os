/**
 * Conviction swing sizing and share-count scorecard — pure, no I/O.
 * Success metric is shares gained net of costs, not £ P&L.
 */

import { breakEvenBuyBackPrice, roundTrip } from "./costs.js";

export const DEFAULT_SWING_SLICE_PCT = 0.25;

/** Quantity of the position that may be swung (never the core). */
export function swingSliceQty(
  heldQty: number,
  slicePct: number = DEFAULT_SWING_SLICE_PCT,
): number {
  if (!(heldQty > 0) || !(slicePct > 0)) return 0;
  return Math.min(heldQty, heldQty * Math.min(1, slicePct));
}

export type SwingSellPlan = {
  sellQty: number;
  sellPrice: number;
  proceedsGbp: number;
  /** Buy-back price that yields more shares after round-trip costs. */
  breakEvenBuyPrice: number | null;
  roundTripCostGbp: number;
  roundTripCostPct: number;
};

export function planSwingSell(args: {
  heldQty: number;
  sellPrice: number;
  slicePct?: number;
  exchange?: "LSE" | "US" | "OTHER";
}): SwingSellPlan {
  const sellQty = swingSliceQty(args.heldQty, args.slicePct);
  const proceedsGbp = sellQty * Math.max(0, args.sellPrice);
  const exchange = args.exchange ?? "US";
  const cost = roundTrip({
    sellProceedsGbp: proceedsGbp,
    buyNotionalGbp: proceedsGbp,
    exchange,
  });
  return {
    sellQty,
    sellPrice: args.sellPrice,
    proceedsGbp,
    breakEvenBuyPrice: breakEvenBuyBackPrice({
      sellPrice: args.sellPrice,
      shares: sellQty,
      exchange,
    }),
    roundTripCostGbp: cost.totalGbp,
    roundTripCostPct: cost.totalPct,
  };
}

export type ClosedSwingPair = {
  symbol: string;
  soldQty: number;
  sellPrice: number;
  buyQty: number;
  buyPrice: number;
  /** Shares gained (positive) or lost (negative) after costs. */
  shareDelta: number;
  costGbp: number;
};

/**
 * Grade a completed sell → buy-back: buy with the same net proceeds after
 * round-trip costs at `buyPrice`. Share delta is the success metric.
 */
export function gradeSwingPair(args: {
  symbol: string;
  soldQty: number;
  sellPrice: number;
  buyPrice: number;
  exchange?: "LSE" | "US" | "OTHER";
}): ClosedSwingPair | null {
  if (
    !(args.soldQty > 0) ||
    !(args.sellPrice > 0) ||
    !(args.buyPrice > 0)
  ) {
    return null;
  }
  const proceeds = args.soldQty * args.sellPrice;
  const exchange = args.exchange ?? "US";
  const cost = roundTrip({
    sellProceedsGbp: proceeds,
    buyNotionalGbp: proceeds,
    exchange,
  });
  const net = Math.max(0, proceeds - cost.totalGbp);
  const buyQty = net / args.buyPrice;
  return {
    symbol: args.symbol,
    soldQty: args.soldQty,
    sellPrice: args.sellPrice,
    buyQty,
    buyPrice: args.buyPrice,
    shareDelta: buyQty - args.soldQty,
    costGbp: cost.totalGbp,
  };
}

export type OpenSwingScorecard = {
  symbol: string;
  soldQty: number;
  soldAt: number;
  breakEvenBuyPrice: number | null;
  /** Current price vs break-even: negative = still above BE (need lower). */
  gapToBreakEvenPct: number | null;
  daysOpen: number;
};

export function openSwingScorecard(args: {
  symbol: string;
  soldQty: number;
  soldAt: number;
  currentPrice: number;
  soldOn: string;
  asOf: string;
  exchange?: "LSE" | "US" | "OTHER";
}): OpenSwingScorecard {
  const be = breakEvenBuyBackPrice({
    sellPrice: args.soldAt,
    shares: args.soldQty,
    exchange: args.exchange ?? "US",
  });
  let gap: number | null = null;
  if (be != null && be > 0 && args.currentPrice > 0) {
    gap = (args.currentPrice - be) / be;
  }
  const t0 = Date.parse(args.soldOn + "T00:00:00Z");
  const t1 = Date.parse(args.asOf + "T00:00:00Z");
  const daysOpen =
    Number.isFinite(t0) && Number.isFinite(t1)
      ? Math.max(0, Math.round((t1 - t0) / 86_400_000))
      : 0;
  return {
    symbol: args.symbol,
    soldQty: args.soldQty,
    soldAt: args.soldAt,
    breakEvenBuyPrice: be,
    gapToBreakEvenPct: gap,
    daysOpen,
  };
}
