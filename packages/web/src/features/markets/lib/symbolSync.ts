/**
 * Collect Yahoo tickers from portfolio + watchlist for Worker symbol sync.
 */

import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { holdingKey, isOpenHolding } from "@/features/markets/lib/portfolioTypes";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import type { HoldingOverride } from "@/features/markets/lib/holdingOverrides";
import type { WatchItem } from "@/features/markets/lib/insightsStore";
import type { SymbolSource } from "@/features/markets/lib/symbolSyncTypes";
import type { CryptoPosition } from "@investment-tracker/core";
import { cryptoChartSymbol } from "@/features/crypto/lib/cryptoPrices";

const BENCHMARKS = ["VWRL.L", "VUAG.L"] as const;

/** Held first: the server keeps the first 120 names and marks the rest closed. */
const ORDER: Record<SymbolSource, number> = { held: 0, benchmark: 1, watch: 2, closed: 3 };

export function collectSymbolSyncEntries(args: {
  holdings: TaggedHolding[];
  watchlist: WatchItem[];
  getHoldingOverride: (key: string) => HoldingOverride | undefined;
  /** Coins held on the Crypto page — held like shares, so the weekly scan and alerts cover them. */
  cryptoPositions?: CryptoPosition[];
}): Array<{ symbol: string; source: SymbolSource }> {
  const out: Array<{ symbol: string; source: SymbolSource }> = [];
  for (const sym of BENCHMARKS) {
    out.push({ symbol: sym, source: "benchmark" });
  }
  for (const w of args.watchlist) {
    if (w.symbol?.trim()) {
      out.push({ symbol: w.symbol.trim().toUpperCase(), source: "watch" });
    }
  }
  for (const h of args.holdings) {
    const key = holdingKey(h.owner, h.account, h.stock);
    const ovr = args.getHoldingOverride(key);
    const meta = resolveHoldingTickerMeta(h.stock, ovr);
    const ticker = meta?.ticker ?? ovr?.yahooTicker;
    if (!ticker?.trim()) continue;
    const source: SymbolSource = isOpenHolding(h) ? "held" : "closed";
    out.push({ symbol: ticker.trim().toUpperCase(), source });
  }
  for (const p of args.cryptoPositions ?? []) {
    if (!(p.quantity > 0) || !p.asset?.trim()) continue;
    out.push({ symbol: cryptoChartSymbol(p.asset), source: "held" });
  }
  // Stable sort, so a long sold history or watchlist cannot push a holding
  // (shares or coins) past the server's cap.
  return out
    .map((e, i) => ({ e, i }))
    .sort((a, b) => ORDER[a.e.source] - ORDER[b.e.source] || a.i - b.i)
    .map(({ e }) => e);
}
