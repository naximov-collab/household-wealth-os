import {
  ENGINE_VERSION,
  analyseFromTransactions,
  analyseHlWorkbookValidated,
  hasBlockingErrors,
  type StockResult,
  type ValidationIssue,
} from "@investment-tracker/engine";
import {
  appendOwnerBatch,
  clearOwnerHistory,
  getOwnerRawTransactions,
  type HistoryBatch,
} from "@/features/markets/lib/historyStore";
import {
  mergeOwnerIntoSnapshot,
  sourceForOwner,
  type OwnerTag,
  type PortfolioSnapshot,
} from "@/features/markets/lib/portfolioTypes";

export class ImportValidationError extends Error {
  readonly issues: ValidationIssue[];
  constructor(message: string, issues: ValidationIssue[]) {
    super(message);
    this.name = "ImportValidationError";
    this.issues = issues;
  }
}

async function fileFingerprint(buf: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const hash = await subtle.digest("SHA-256", buf);
      return [...new Uint8Array(hash)]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // fall through
    }
  }
  return fallbackHash(buf);
}

function fallbackHash(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 16777619);
    h2 ^= bytes[i];
    h2 = Math.imul(h2, 0x01000193);
  }
  h1 ^= bytes.length;
  h2 ^= bytes.length << 1;
  const a = (h1 >>> 0).toString(16).padStart(8, "0");
  const b = (h2 >>> 0).toString(16).padStart(8, "0");
  return `fnv_${a}${b}_${bytes.length}`;
}

interface ImportResult {
  snapshot: PortfolioSnapshot;
  issues: ValidationIssue[];
  warnings: string[];
  incremental?: {
    added: number;
    skippedDuplicates: number;
    historyTotal: number;
    previousHistory: number;
    incomingRows: number;
  };
  lastBatch?: HistoryBatch;
  stats?: {
    isaRows: number;
    sippRows: number;
    tradeRows: number;
    duplicateRows: number;
    rowsMissingDate: number;
    rowsMissingValue: number;
  };
}

interface ImportHlOptions {
  owner: OwnerTag;
  existingSnapshot?: PortfolioSnapshot | null;
  /**
   * Incremental (default): append + dedupe into history, recompute from full history.
   * Replace: wipe this owner's history first, then load the file as the full book.
   */
  mode?: "incremental" | "replace";
  rejectDuplicateFile?: boolean;
  /** Used only when a CSV names neither ISA nor SIPP. */
  csvAccount?: "ISA" | "SIPP";
}

/**
 * Validate + parse HL Excel, merge into aggregate history (deduped), recompute book.
 */
export async function importHlExcelFile(
  file: File,
  options: ImportHlOptions,
): Promise<ImportResult> {
  const owner = options.owner;
  const existing = options.existingSnapshot ?? null;
  const mode = options.mode ?? "incremental";
  const prev = sourceForOwner(existing, owner);

  const buffer = await file.arrayBuffer();
  const fileHash = await fileFingerprint(buffer);
  const issues: ValidationIssue[] = [];

  if (mode === "replace") {
    clearOwnerHistory(owner);
    issues.push({
      severity: "warning",
      code: "HISTORY_REPLACED",
      message: `${owner}: previous transaction history cleared; this file is the new full ledger.`,
    });
  }

  if (prev?.fileHash && prev.fileHash === fileHash && mode === "incremental") {
    issues.push({
      severity: options.rejectDuplicateFile ? "error" : "warning",
      code: "DUPLICATE_FILE",
      message: `This file matches the last batch for ${owner} (“${prev.sourceFileName}”). Overlapping rows will be skipped; only new lines are added.`,
    });
  }

  const result = analyseHlWorkbookValidated(buffer, {
    fileMeta: { name: file.name, size: file.size, type: file.type },
    csvAccount: options.csvAccount,
  });

  issues.push(...result.issues);

  if (hasBlockingErrors(issues) || result.transactions.length === 0) {
    const firstError =
      issues.find((i) => i.severity === "error")?.message ??
      "Import failed validation.";
    throw new ImportValidationError(firstError, issues);
  }

  // Incremental history merge (dedupe across all prior batches)
  const { history, merge } = appendOwnerBatch({
    owner,
    incoming: result.transactions,
    sourceFileName: file.name,
    fileHash,
  });

  const lastBatch = history.batches[history.batches.length - 1];

  issues.push({
    severity: "warning",
    code: "INCREMENTAL_MERGE",
    message:
      merge.added.length === 0
        ? `${owner}: no new rows — all ${merge.incomingUnique} unique line(s) in this file were already in history (${merge.previousCount} total).`
        : `${owner}: added ${merge.added.length} new row(s), skipped ${merge.skippedDuplicates} duplicate(s) already in history. History now ${merge.newCount} row(s) (was ${merge.previousCount}).`,
  });

  // Recompute portfolio from full aggregated history
  const fullTxns = getOwnerRawTransactions(owner);
  const output = analyseFromTransactions(fullTxns);
  const open = output.results.filter((r) => r.heldQty > 1e-6);

  for (const r of output.results) {
    for (const w of r.warnings) {
      issues.push({
        severity: "warning",
        code: "ENGINE_WARNING",
        message: `${owner} · ${r.account} · ${r.stock}: ${w}`,
        where: r.account,
      });
    }
  }

  if (result.stats) {
    const s = result.stats;
    issues.push({
      severity: "warning",
      code: "IMPORT_STATS",
      message: `${owner} batch: ${s.isaRows} ISA + ${s.sippRows} SIPP row(s) in file; ${s.tradeRows} trade ref(s). Open positions after recompute: ${open.length}.`,
    });
  }

  const importedAt = new Date().toISOString();
  const holdings: StockResult[] = output.results.map((r) => ({
    ...r,
    openLots: r.openLots ?? [],
  }));

  const merged = mergeOwnerIntoSnapshot(existing, owner, holdings, {
    sourceFileName: file.name,
    fileHash,
    importedAt,
    transactionCount: output.results.reduce((s, r) => s + r.tradeCount, 0),
    openCount: open.length,
    summary: output.summary,
    historyRows: merge.newCount,
    lastBatchAdded: merge.added.length,
    lastBatchSkipped: merge.skippedDuplicates,
  });
  const snapshot: PortfolioSnapshot = { ...merged, engineVersion: ENGINE_VERSION };

  const seen = new Set<string>();
  const uniqueIssues = issues.filter((i) => {
    const k = `${i.severity}|${i.code}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return {
    snapshot,
    issues: uniqueIssues,
    warnings: uniqueIssues
      .filter((i) => i.severity === "warning")
      .map((i) => i.message),
    incremental: {
      added: merge.added.length,
      skippedDuplicates: merge.skippedDuplicates,
      historyTotal: merge.newCount,
      previousHistory: merge.previousCount,
      incomingRows: result.transactions.length,
    },
    lastBatch,
    stats: result.stats,
  };
}
