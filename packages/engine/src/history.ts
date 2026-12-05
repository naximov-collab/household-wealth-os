import type { RawTransaction } from "./types.js";

/**
 * Stable fingerprint for deduplicating HL rows across incremental uploads.
 * Includes all fields that define a unique ledger line.
 */
export function transactionFingerprint(t: RawTransaction): string {
  return [
    t.account,
    t.tradeDate ?? "",
    t.settleDate ?? "",
    t.reference.trim(),
    t.description.trim(),
    t.quantity ?? "",
    t.unitCostP ?? "",
    t.valueGbp ?? "",
  ].join("|");
}

export interface MergeHistoryResult {
  /** Full deduplicated history (sorted for engine) */
  merged: RawTransaction[];
  /** Rows newly added from this batch */
  added: RawTransaction[];
  /** Count skipped because fingerprint already present */
  skippedDuplicates: number;
  /** Incoming batch size after in-file dedupe */
  incomingUnique: number;
  previousCount: number;
  newCount: number;
}

/**
 * Aggregate existing history with a new batch, skipping exact duplicates.
 * Prefer first-seen row when fingerprints match.
 */
export function mergeTransactionHistories(
  existing: RawTransaction[],
  incoming: RawTransaction[],
): MergeHistoryResult {
  const map = new Map<string, RawTransaction>();
  for (const t of existing) {
    map.set(transactionFingerprint(t), t);
  }
  const previousCount = map.size;

  // In-batch unique first
  const batchUnique = new Map<string, RawTransaction>();
  for (const t of incoming) {
    const fp = transactionFingerprint(t);
    if (!batchUnique.has(fp)) batchUnique.set(fp, t);
  }

  const added: RawTransaction[] = [];
  let skippedDuplicates = 0;
  for (const [fp, t] of batchUnique) {
    if (map.has(fp)) {
      skippedDuplicates += 1;
    } else {
      map.set(fp, t);
      added.push(t);
    }
  }

  const merged = sortTransactions([...map.values()]);
  return {
    merged,
    added,
    skippedDuplicates,
    incomingUnique: batchUnique.size,
    previousCount,
    newCount: merged.length,
  };
}

/** Chronological order for cost-basis / PAD processing */
export function sortTransactions(txns: RawTransaction[]): RawTransaction[] {
  return [...txns].sort((a, b) => {
    const da = a.tradeDate ?? "";
    const db = b.tradeDate ?? "";
    if (da !== db) return da < db ? -1 : 1;
    if (a.account !== b.account) return a.account.localeCompare(b.account);
    if (a.reference !== b.reference) return a.reference.localeCompare(b.reference);
    return a.description.localeCompare(b.description);
  });
}
