import {
  mergeTransactionHistories,
  transactionFingerprint,
  type MergeHistoryResult,
  type RawTransaction,
} from "@investment-tracker/engine";
import type { OwnerTag } from "@/features/markets/lib/portfolioTypes";
import { defineBag } from "@/features/sync/bagStore";

interface StoredTxn extends RawTransaction {
  fingerprint: string;
  firstSeenAt: string;
  lastSourceFile: string;
}

interface OwnerHistory {
  owner: OwnerTag;
  updatedAt: string;
  /** Deduplicated aggregate ledger */
  transactions: StoredTxn[];
  /** Recent import batches (audit) */
  batches: HistoryBatch[];
}

export interface HistoryBatch {
  importedAt: string;
  sourceFileName: string;
  fileHash: string;
  incomingRows: number;
  added: number;
  skippedDuplicates: number;
  historyTotalAfter: number;
}

interface HouseholdHistoryFile {
  version: 1;
  updatedAt: string;
  byOwner: Partial<Record<OwnerTag, OwnerHistory>>;
}

const HISTORY_KEY = "hl-transaction-history-v1";

function emptyHistory(): HouseholdHistoryFile {
  return { version: 1, updatedAt: new Date().toISOString(), byOwner: {} };
}

const historyBag = defineBag<HouseholdHistoryFile>({
  key: HISTORY_KEY,
  empty: emptyHistory,
  read: (p) => {
    if (!p.byOwner || typeof p.byOwner !== "object") return null;
    return {
      version: 1,
      updatedAt:
        typeof p.updatedAt === "string" ? p.updatedAt : new Date().toISOString(),
      byOwner: p.byOwner as HouseholdHistoryFile["byOwner"],
    };
  },
  write: (file) => ({ byOwner: file.byOwner }),
});

function loadHistoryFile(): HouseholdHistoryFile {
  return historyBag.load();
}

function saveHistoryFile(file: HouseholdHistoryFile): void {
  historyBag.save(file);
}

export function clearHistoryFile(): void {
  historyBag.clear();
}

export function clearOwnerHistory(owner: OwnerTag): void {
  const file = loadHistoryFile();
  delete file.byOwner[owner];
  saveHistoryFile(file);
}

export function getOwnerRawTransactions(owner: OwnerTag): RawTransaction[] {
  const h = loadHistoryFile().byOwner[owner];
  return (h?.transactions ?? []).map(stripStored);
}

interface IncrementalMergeResult {
  history: OwnerHistory;
  merge: MergeHistoryResult;
  household: HouseholdHistoryFile;
}

/**
 * Append a validated batch into the owner's aggregate history (deduped).
 */
export function appendOwnerBatch(args: {
  owner: OwnerTag;
  incoming: RawTransaction[];
  sourceFileName: string;
  fileHash: string;
}): IncrementalMergeResult {
  const household = loadHistoryFile();
  const prev = household.byOwner[args.owner];
  const existingRaw: RawTransaction[] = (prev?.transactions ?? []).map(
    stripStored,
  );

  const merge = mergeTransactionHistories(existingRaw, args.incoming);
  const now = new Date().toISOString();
  const prevByFp = new Map(
    (prev?.transactions ?? []).map((t) => [t.fingerprint, t]),
  );

  const addedFp = new Set(
    merge.added.map((t) => transactionFingerprint(t)),
  );

  const stored: StoredTxn[] = merge.merged.map((t) => {
    const fingerprint = transactionFingerprint(t);
    const old = prevByFp.get(fingerprint);
    return {
      ...t,
      fingerprint,
      firstSeenAt: old?.firstSeenAt ?? now,
      lastSourceFile: addedFp.has(fingerprint)
        ? args.sourceFileName
        : (old?.lastSourceFile ?? args.sourceFileName),
    };
  });

  const batch: HistoryBatch = {
    importedAt: now,
    sourceFileName: args.sourceFileName,
    fileHash: args.fileHash,
    incomingRows: args.incoming.length,
    added: merge.added.length,
    skippedDuplicates: merge.skippedDuplicates,
    historyTotalAfter: merge.newCount,
  };

  const history: OwnerHistory = {
    owner: args.owner,
    updatedAt: now,
    transactions: stored,
    batches: [...(prev?.batches ?? []), batch].slice(-50),
  };

  household.byOwner[args.owner] = history;
  household.updatedAt = now;
  saveHistoryFile(household);

  return { history, merge, household };
}

function stripStored(t: StoredTxn | RawTransaction): RawTransaction {
  return {
    account: t.account,
    tradeDate: t.tradeDate,
    settleDate: t.settleDate,
    reference: t.reference,
    description: t.description,
    unitCostP: t.unitCostP,
    quantity: t.quantity,
    valueGbp: t.valueGbp,
  };
}

/** Downloadable aggregate history JSON (backup / audit). */
export function downloadHistoryFile(
  filename = "hl-transaction-history.json",
): void {
  const file = loadHistoryFile();
  const blob = new Blob([JSON.stringify(file, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Import a previously downloaded history file (replaces local history). */
export function importHistoryFileJson(json: unknown): HouseholdHistoryFile {
  const file = json as HouseholdHistoryFile;
  if (!file || file.version !== 1 || typeof file.byOwner !== "object") {
    throw new Error(
      "Invalid history file (expected version 1 household history).",
    );
  }
  saveHistoryFile(file);
  return file;
}

export function historyStats(): {
  owner: OwnerTag;
  rows: number;
  batches: number;
  updatedAt?: string;
}[] {
  const file = loadHistoryFile();
  return (["Alex", "Sam"] as OwnerTag[]).map((owner) => {
    const h = file.byOwner[owner];
    return {
      owner,
      rows: h?.transactions.length ?? 0,
      batches: h?.batches.length ?? 0,
      updatedAt: h?.updatedAt,
    };
  });
}
