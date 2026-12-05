/**
 * After an HL import: seed re-entry watches and match journal ↔ clearance / HL.
 */

import { getOwnerRawTransactions } from "@/features/markets/lib/historyStore";
import {
  loadLiveInsights,
  saveLiveInsights,
} from "@/features/markets/lib/insightsStore";
import { applyJournalMatches } from "@/features/markets/lib/journalMatch";
import { loadJournal, saveJournal } from "@/features/markets/lib/journalStore";
import { loadClearances, saveClearances } from "@/features/markets/lib/clearanceStore";
import {
  closedNamesFromHoldings,
  upsertReentryWatches,
} from "@/features/markets/lib/reentryWatch";
import type { OwnerTag, PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";

export function afterBookImport(
  snapshot: PortfolioSnapshot,
): {
  reentryWatches: number;
  journalLinked: number;
  hlLinked: number;
  clearancesMarkedTraded: number;
} {
  const before = loadLiveInsights();
  const closed = closedNamesFromHoldings(snapshot.holdings);
  const nextInsights = upsertReentryWatches(before, closed);
  const added = nextInsights.watchlist.length - before.watchlist.length;
  if (nextInsights !== before) saveLiveInsights(nextInsights);

  const txns = (["Alex", "Sam"] as OwnerTag[]).flatMap((owner) =>
    getOwnerRawTransactions(owner),
  );
  const matched = applyJournalMatches(loadJournal(), loadClearances(), txns);
  if (matched.journalLinked > 0 || matched.hlLinked > 0) {
    saveJournal(matched.entries);
  }
  if (matched.clearancesMarkedTraded > 0) {
    saveClearances(matched.clearances);
  }

  return {
    reentryWatches: Math.max(0, added),
    journalLinked: matched.journalLinked,
    hlLinked: matched.hlLinked,
    clearancesMarkedTraded: matched.clearancesMarkedTraded,
  };
}
