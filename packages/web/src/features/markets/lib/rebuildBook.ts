/**
 * Rebuild the stored book from the HL history already on this device when the
 * engine's rules change (ENGINE_VERSION), so a fix applies without a re-upload.
 * Loaded on demand: only when a book is older than the engine.
 */

import { ENGINE_VERSION, analyseFromTransactions } from "@investment-tracker/engine";
import { getOwnerRawTransactions } from "@/features/markets/lib/historyStore";
import {
  mergeOwnerIntoSnapshot,
  type PortfolioSnapshot,
} from "@/features/markets/lib/portfolioTypes";

/**
 * Recompute each person's lines from their stored HL rows with today's rules.
 * Keeps each person's import record and the last prices (the caller refreshes
 * prices so values follow any corrected share counts). Null when no person has
 * stored rows, so nothing is changed.
 */
export function rebuildBookFromHistory(snap: PortfolioSnapshot): PortfolioSnapshot | null {
  let next: PortfolioSnapshot = snap;
  let rebuilt = 0;
  for (const source of snap.sources ?? []) {
    const txns = getOwnerRawTransactions(source.owner);
    if (txns.length === 0) continue;
    const output = analyseFromTransactions(txns);
    next = mergeOwnerIntoSnapshot(
      next,
      source.owner,
      output.results.map((r) => ({ ...r, openLots: r.openLots ?? [] })),
      {
        ...source,
        transactionCount: output.results.reduce((s, r) => s + r.tradeCount, 0),
        openCount: output.results.filter((r) => r.heldQty > 1e-6).length,
        summary: output.summary,
      },
    );
    rebuilt += 1;
  }
  if (rebuilt === 0) return null;
  return {
    ...next,
    importedAt: snap.importedAt,
    marketValues: snap.marketValues,
    gbpPerShare: snap.gbpPerShare,
    pricesAsOf: snap.pricesAsOf,
    fx: snap.fx,
    engineVersion: ENGINE_VERSION,
  };
}
