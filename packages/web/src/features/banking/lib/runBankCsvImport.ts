import {
  categoriseAll,
  inferMonzoExportKind,
  latestBalanceFromTransactions,
  mergeBankTransactionsIncremental,
  parseBankCsvSlice,
  planBankCsvParse,
  type BankTransaction,
  type BankingBook,
  type CategoryRule,
} from "@investment-tracker/core";
import {
  dateRangeOf,
  writeLastBankImport,
  type BankCsvImportPhase,
  type BankCsvImportSummary,
} from "@/features/banking/lib/bankCsvImport";
import { importTargetPercent } from "@/features/banking/lib/bankCsvProgress";

const PARSE_CHUNK = 250;
const MERGE_CHUNK = 250;
const CATEGORISE_CHUNK = 200;

export type BankCsvImportJob = {
  phase: BankCsvImportPhase;
  fileName: string;
  accountId: string;
  accountLabel: string;
  targetPercent: number;
  rowsDone: number;
  rowsTotal: number;
  mergeDone: number;
  mergeTotal: number;
  summary: BankCsvImportSummary | null;
  error: string | null;
  flexHint: string | null;
};

export const idleBankCsvImportJob = (): BankCsvImportJob => ({
  phase: "idle",
  fileName: "",
  accountId: "",
  accountLabel: "",
  targetPercent: 0,
  rowsDone: 0,
  rowsTotal: 0,
  mergeDone: 0,
  mergeTotal: 0,
  summary: null,
  error: null,
  flexHint: null,
});

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "undefined") {
      setTimeout(resolve, 0);
      return;
    }
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });
}

function targetOf(job: BankCsvImportJob): number {
  return importTargetPercent({
    phase: job.phase,
    rowsDone: job.rowsDone,
    rowsTotal: job.rowsTotal,
    mergeDone: job.mergeDone,
    mergeTotal: job.mergeTotal,
  });
}

export async function runBankCsvImport(args: {
  file: File;
  accountId: string;
  accountLabel: string;
  getLive: () => BankingBook;
  persist: (book: BankingBook) => void;
  rules: CategoryRule[];
  isCancelled: () => boolean;
  onProgress: (job: BankCsvImportJob) => void;
}): Promise<void> {
  const base: BankCsvImportJob = {
    ...idleBankCsvImportJob(),
    phase: "reading",
    fileName: args.file.name,
    accountId: args.accountId,
    accountLabel: args.accountLabel,
    targetPercent: 6,
  };
  const emit = (patch: Partial<BankCsvImportJob>) => {
    const next = { ...base, ...patch };
    next.targetPercent = targetOf(next);
    Object.assign(base, next);
    args.onProgress({ ...next });
  };

  emit({ phase: "reading" });
  await yieldToPaint();
  if (args.isCancelled()) return;

  let text: string;
  try {
    text = await args.file.text();
  } catch (e) {
    emit({
      phase: "error",
      error: e instanceof Error ? e.message : "Could not read that file.",
    });
    return;
  }
  if (args.isCancelled()) return;

  const plan = planBankCsvParse(text, args.accountId, args.file.name);
  if (plan.errors.length) {
    emit({ phase: "error", error: plan.errors.join(" · ") });
    return;
  }

  const dataRows = Math.max(0, plan.lines.length - 1);
  emit({
    phase: "parsing",
    rowsDone: 0,
    rowsTotal: dataRows,
  });
  await yieldToPaint();

  const parsed: BankTransaction[] = [];
  let skippedZero = 0;
  let skippedBadDate = 0;
  for (let i = 1; i < plan.lines.length; i += PARSE_CHUNK) {
    if (args.isCancelled()) return;
    const end = Math.min(i + PARSE_CHUNK, plan.lines.length);
    const slice = parseBankCsvSlice(plan, i, end);
    parsed.push(...slice.transactions);
    skippedZero += slice.skippedZero;
    skippedBadDate += slice.skippedBadDate;
    emit({
      phase: "parsing",
      rowsDone: end - 1,
      rowsTotal: dataRows,
    });
    await yieldToPaint();
  }
  parsed.sort((a, b) => b.date.localeCompare(a.date));

  if (args.isCancelled()) return;
  emit({
    phase: "saving",
    rowsDone: dataRows,
    rowsTotal: dataRows,
    mergeDone: 0,
    mergeTotal: Math.max(1, parsed.length),
  });
  await yieldToPaint();

  const live0 = args.getLive();
  const priorIds = new Set(live0.transactions.map((t) => t.id));
  let working = live0.transactions;
  let added = 0;
  let skippedDupes = 0;
  let updated = 0;

  if (parsed.length === 0) {
    const summary: BankCsvImportSummary = {
      fileName: args.file.name,
      accountId: args.accountId,
      accountLabel: args.accountLabel,
      added: 0,
      skippedDupes: 0,
      updated: 0,
      skippedZero,
      skippedBadDate,
      parsed: 0,
      from: null,
      to: null,
    };
    writeLastBankImport({ ...summary, at: new Date().toISOString() });
    emit({ phase: "done", summary, mergeDone: 1, mergeTotal: 1 });
    return;
  }

  const incomingChunks = Math.ceil(parsed.length / MERGE_CHUNK);
  for (let i = 0; i < parsed.length; i += MERGE_CHUNK) {
    if (args.isCancelled()) return;
    const chunk = parsed.slice(i, i + MERGE_CHUNK);
    const merged = mergeBankTransactionsIncremental(working, chunk, {
      maxRows: 12_000,
    });
    working = merged.transactions;
    added += merged.added;
    skippedDupes += merged.skippedDupes;
    updated += merged.updated;
    emit({
      phase: "saving",
      mergeDone: Math.min(parsed.length, i + MERGE_CHUNK),
      mergeTotal: parsed.length + Math.ceil(parsed.length * 0.3),
    });
    await yieldToPaint();
  }

  const newRows: number[] = [];
  for (let i = 0; i < working.length; i++) {
    if (!priorIds.has(working[i].id)) newRows.push(i);
  }
  const catTotal = incomingChunks + Math.max(1, Math.ceil(newRows.length / CATEGORISE_CHUNK));
  let catStep = incomingChunks;
  for (let i = 0; i < newRows.length; i += CATEGORISE_CHUNK) {
    if (args.isCancelled()) return;
    const slice = newRows.slice(i, i + CATEGORISE_CHUNK);
    for (const idx of slice) {
      working[idx] =
        categoriseAll([working[idx]], { force: false, rules: args.rules })[0] ??
        working[idx];
    }
    catStep += 1;
    emit({
      phase: "saving",
      mergeDone: catStep,
      mergeTotal: catTotal,
    });
    await yieldToPaint();
  }

  if (args.isCancelled()) return;
  const liveNow = args.getLive();
  let nextBook: BankingBook = { ...liveNow, transactions: working };
  const bal = latestBalanceFromTransactions(parsed, args.accountId);
  const acc = nextBook.accounts.find((a) => a.id === args.accountId);
  if (bal && acc) {
    nextBook = {
      ...nextBook,
      accounts: nextBook.accounts.map((a) =>
        a.id === acc.id
          ? { ...acc, balance: bal.balance, asOf: bal.asOf, source: "csv" }
          : a,
      ),
    };
  }
  try {
    args.persist(nextBook);
  } catch (e) {
    emit({
      phase: "error",
      error:
        e instanceof Error && e.message
          ? e.message
          : "The browser could not save that statement.",
    });
    return;
  }

  const kind = inferMonzoExportKind(parsed);
  const flexHint =
    kind === "flex"
      ? "Looks like a Monzo Flex export — map this file to a BNPL (Monzo Flex) account."
      : kind === "mixed"
        ? "Mix of card + Flex rows detected."
        : null;
  const range = dateRangeOf(parsed.map((t) => t.date));
  const summary: BankCsvImportSummary = {
    fileName: args.file.name,
    accountId: args.accountId,
    accountLabel: args.accountLabel,
    added,
    skippedDupes,
    updated,
    skippedZero,
    skippedBadDate,
    parsed: parsed.length,
    from: range.from,
    to: range.to,
  };
  writeLastBankImport({ ...summary, at: new Date().toISOString() });
  emit({
    phase: "done",
    summary,
    flexHint,
    mergeDone: 1,
    mergeTotal: 1,
  });
}
