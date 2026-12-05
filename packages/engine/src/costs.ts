/**
 * Hargreaves Lansdown retail dealing cost model (approximate, educational).
 * Used to show round-trip hurdles and break-even buy-back prices.
 */

export type DealTier = "online";

/** Online share dealing fee by consideration band (HL published tiers). */
export function dealFee(considerationGbp: number, _tier: DealTier = "online"): number {
  const c = Math.max(0, considerationGbp);
  if (c < 1_000) return 5.95;
  if (c < 5_000) return 14.95;
  if (c < 10_000) return 19.95;
  if (c < 25_000) return 29.95;
  return 34.95;
}

/** FX charge on overseas deals — about 1% each way on smaller tickets. */
export function fxCharge(amountGbp: number, rate = 0.01): number {
  return Math.max(0, amountGbp) * rate;
}

/** UK stamp duty on share buys (0.5%). Overseas / ETFs: 0. */
export function stampDuty(exchange: "LSE" | "US" | "OTHER", buyGbp: number): number {
  if (exchange !== "LSE") return 0;
  return Math.max(0, buyGbp) * 0.005;
}

export type RoundTripArgs = {
  sellProceedsGbp: number;
  /** Expected buy-back notional (£), usually same as sell for a round trip. */
  buyNotionalGbp: number;
  exchange: "LSE" | "US" | "OTHER";
  fxRate?: number;
};

export type RoundTripCost = {
  sellFee: number;
  buyFee: number;
  sellFx: number;
  buyFx: number;
  stamp: number;
  totalGbp: number;
  /** Total as a fraction of sell proceeds. */
  totalPct: number;
};

export function roundTrip(args: RoundTripArgs): RoundTripCost {
  const fx = args.fxRate ?? (args.exchange === "US" ? 0.01 : 0);
  const sellFee = dealFee(args.sellProceedsGbp);
  const buyFee = dealFee(args.buyNotionalGbp);
  const sellFx = args.exchange === "US" ? fxCharge(args.sellProceedsGbp, fx) : 0;
  const buyFx = args.exchange === "US" ? fxCharge(args.buyNotionalGbp, fx) : 0;
  const stamp = stampDuty(args.exchange, args.buyNotionalGbp);
  const totalGbp = sellFee + buyFee + sellFx + buyFx + stamp;
  const totalPct =
    args.sellProceedsGbp > 0 ? totalGbp / args.sellProceedsGbp : 0;
  return { sellFee, buyFee, sellFx, buyFx, stamp, totalGbp, totalPct };
}

/**
 * Break-even buy-back price per share after a swing sell: the price below
 * which buying back the same £ proceeds yields more shares net of costs.
 *
 * soldShares * sellPrice = proceeds; after costs, buyShares = (proceeds - costs) / buyPrice.
 * For buyShares > soldShares: buyPrice < (proceeds - costs) / soldShares.
 */
export function breakEvenBuyBackPrice(args: {
  sellPrice: number;
  shares: number;
  exchange: "LSE" | "US" | "OTHER";
  fxRate?: number;
}): number | null {
  if (!(args.sellPrice > 0) || !(args.shares > 0)) return null;
  const proceeds = args.sellPrice * args.shares;
  const costs = roundTrip({
    sellProceedsGbp: proceeds,
    buyNotionalGbp: proceeds,
    exchange: args.exchange,
    fxRate: args.fxRate,
  });
  const net = proceeds - costs.totalGbp;
  if (!(net > 0)) return null;
  return net / args.shares;
}
