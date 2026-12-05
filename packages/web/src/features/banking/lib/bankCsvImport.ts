/**
 * Bank statement import — status copy + last-import focus for Categories.
 * Pure helpers so Categories can open the year/month that was just saved.
 */

const LAST_BANK_IMPORT_KEY = "wealth-os-last-bank-import-v1";
const LAST_BANK_IMPORT_FRESH_MS = 30 * 60 * 1000;

export type BankCsvImportPhase =
  | "idle"
  | "reading"
  | "parsing"
  | "saving"
  | "done"
  | "error";

export type BankCsvImportSummary = {
  fileName: string;
  accountId: string;
  accountLabel: string;
  added: number;
  skippedDupes: number;
  updated: number;
  skippedZero: number;
  skippedBadDate: number;
  parsed: number;
  from: string | null;
  to: string | null;
};

export type LastBankImport = BankCsvImportSummary & {
  at: string;
};

type BankCsvImportTone = "ok" | "warn" | "error";

type BankCsvImportCopy = {
  tone: BankCsvImportTone;
  title: string;
  detail: string;
  href: string;
};

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function dateRangeOf(
  dates: Array<string | undefined | null>,
): { from: string | null; to: string | null } {
  const ys = dates.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (!ys.length) return { from: null, to: null };
  ys.sort((a, b) => a.localeCompare(b));
  return { from: ys[0], to: ys[ys.length - 1] };
}

export function focusFromImport(
  from: string | null,
  to: string | null,
): { year: string; month: string } | null {
  const raw = to || from;
  if (!raw || raw.length < 7) return null;
  const year = raw.slice(0, 4);
  const month = raw.slice(0, 7);
  if (!/^\d{4}$/.test(year) || !/^\d{4}-\d{2}$/.test(month)) return null;
  return { year, month };
}

export function parseFocusParam(
  raw: string | null | undefined,
): { year: string; month: string | null } | null {
  if (!raw) return null;
  const t = raw.trim();
  if (/^\d{4}-\d{2}$/.test(t)) return { year: t.slice(0, 4), month: t };
  if (/^\d{4}$/.test(t)) return { year: t, month: null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    return { year: t.slice(0, 4), month: t.slice(0, 7) };
  }
  return null;
}

export function cashflowHistoryHref(from: string | null, to: string | null): string {
  const focus = focusFromImport(from, to);
  return focus ? `/cashflow/history?focus=${focus.month}` : "/cashflow/history";
}

export function describeBankCsvImport(
  s: BankCsvImportSummary,
): BankCsvImportCopy {
  const href = cashflowHistoryHref(s.from, s.to);
  const range =
    s.from && s.to
      ? s.from.slice(0, 7) === s.to.slice(0, 7)
        ? s.to.slice(0, 7)
        : `${s.from.slice(0, 7)} – ${s.to.slice(0, 7)}`
      : null;

  if (s.parsed === 0 && s.skippedBadDate > 0) {
    return {
      tone: "error",
      title: "Could not read the dates in that file",
      detail: `${s.skippedBadDate} row${s.skippedBadDate === 1 ? "" : "s"} had a date we do not recognise. Nothing was added to Categories.`,
      href,
    };
  }
  if (s.parsed === 0) {
    return {
      tone: "error",
      title: "No transactions in that file",
      detail:
        s.skippedZero > 0
          ? `${s.skippedZero} row${s.skippedZero === 1 ? "" : "s"} were empty or £0. Nothing was added to Categories.`
          : "The file opened, but there were no statement lines to add.",
      href,
    };
  }
  if (s.added === 0 && s.skippedDupes > 0) {
    return {
      tone: "warn",
      title: `Already in Categories · ${s.accountLabel}`,
      detail:
        `${s.skippedDupes} line${s.skippedDupes === 1 ? "" : "s"} were already stored` +
        (s.updated ? ` · ${s.updated} enriched` : "") +
        (range ? ` · ${range}` : "") +
        ". Open Categories to review the existing months.",
      href,
    };
  }
  if (s.added === 0) {
    return {
      tone: "warn",
      title: "Nothing new to add",
      detail: "The file was read, but Categories did not change.",
      href,
    };
  }
  return {
    tone: "ok",
    title: `${s.added} new line${s.added === 1 ? "" : "s"} in “${s.accountLabel}”`,
    detail:
      (range ? `${range} · ` : "") +
      (s.skippedDupes ? `${s.skippedDupes} already stored · ` : "") +
      (s.updated ? `${s.updated} enriched · ` : "") +
      (s.skippedBadDate ? `${s.skippedBadDate} bad dates skipped · ` : "") +
      (s.skippedZero ? `${s.skippedZero} empty/£0 skipped · ` : "") +
      "shown on Categories.",
    href,
  };
}

export function bankCsvPhaseLabel(
  phase: Exclude<BankCsvImportPhase, "idle" | "done" | "error">,
  fileName: string,
): { title: string; meta: string } {
  if (phase === "reading") {
    return { title: "Reading statement", meta: fileName };
  }
  if (phase === "parsing") {
    return { title: "Reading rows", meta: fileName };
  }
  return { title: "Adding to Categories", meta: fileName };
}

export function historyLedgerPhase(args: {
  storedCount: number;
  pending: boolean;
  kept: number;
  suppressed: number;
  financing: number;
}): "empty" | "preparing" | "ready" {
  if (args.storedCount === 0) return "empty";
  if (args.pending) return "preparing";
  if (args.kept === 0 && args.suppressed === 0 && args.financing === 0) {
    return "preparing";
  }
  return "ready";
}

function defaultStore(): StorageLike | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

export function writeLastBankImport(
  rec: LastBankImport,
  store: StorageLike | null = defaultStore(),
): void {
  if (!store) return;
  try {
    store.setItem(LAST_BANK_IMPORT_KEY, JSON.stringify(rec));
  } catch {
    /* ignore */
  }
}

export function readLastBankImport(
  now = Date.now(),
  store: StorageLike | null = defaultStore(),
): LastBankImport | null {
  if (!store) return null;
  try {
    const raw = store.getItem(LAST_BANK_IMPORT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as LastBankImport;
    if (!p || typeof p.fileName !== "string" || typeof p.at !== "string") {
      return null;
    }
    const t = Date.parse(p.at);
    if (!Number.isFinite(t) || now - t > LAST_BANK_IMPORT_FRESH_MS) return null;
    return p;
  } catch {
    return null;
  }
}
