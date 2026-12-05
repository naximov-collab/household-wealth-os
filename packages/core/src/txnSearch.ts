/**
 * Free-text match for bank transactions (description, amount, date, category).
 * Optimised for large ledgers: parse query once, cheap per-row checks.
 */

import type { BankTransaction } from "./banking";

const MONTH_ALIASES: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

const MONTH_LABELS = [
  "",
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** Precomputed row fields for repeated search against a stable txn list. */
export type TxnSearchIndexRow = {
  txn: BankTransaction;
  desc: string;
  cat: string;
  notes: string;
  monzoType: string;
  account: string;
  date: string; // YYYY-MM-DD
  dateCompact: string; // YYYYMMDD
  dateUk: string; // DD/MM/YYYY
  y: string;
  m: string;
  d: string;
  amountAbs: number;
  amountFixed: string;
  amountInt: string;
};

export type ParsedTxnQuery = {
  raw: string;
  q: string;
  qCompact: string;
  parts: string[];
  amountNum: number | null;
  amountDigits: string | null;
  monthToken: string | null;
  monthNum: string | null;
  yearToken: string | null;
  dayToken: string | null;
};

/** Build a search index once when the ledger / account filter changes. */
export function buildTxnSearchIndex(
  txns: BankTransaction[],
  accountLabel?: (accountId: string) => string,
): TxnSearchIndexRow[] {
  const rows: TxnSearchIndexRow[] = new Array(txns.length);
  for (let i = 0; i < txns.length; i++) {
    const t = txns[i];
    const date = t.date;
    const y = date.slice(0, 4);
    const m = date.slice(5, 7);
    const d = date.slice(8, 10);
    const amountAbs = Math.abs(t.amount);
    const amountFixed = amountAbs.toFixed(2);
    rows[i] = {
      txn: t,
      desc: t.description.toLowerCase(),
      cat: (t.category ?? "other").toLowerCase(),
      notes: (t.notes ?? "").toLowerCase(),
      monzoType: (t.monzoType ?? "").toLowerCase(),
      account: (accountLabel?.(t.accountId) ?? "").toLowerCase(),
      date,
      dateCompact: y + m + d,
      dateUk: `${d}/${m}/${y}`,
      y,
      m,
      d,
      amountAbs,
      amountFixed,
      amountInt: String(Math.trunc(amountAbs)),
    };
  }
  return rows;
}

/** Parse free-text once per keystroke (not per transaction). */
export function parseTxnSearchQuery(query: string): ParsedTxnQuery | null {
  const raw = query.trim();
  if (!raw) return null;
  const q = raw.toLowerCase();
  const qCompact = q.replace(/[\/.\s-]/g, "");
  const parts = q.split(/\s+/).filter(Boolean);

  let amountNum: number | null = null;
  let amountDigits: string | null = null;
  const cleaned = q.replace(/[£$€,\s]/g, "");
  if (cleaned && /^-?\d+(\.\d+)?$/.test(cleaned)) {
    const n = Math.abs(Number(cleaned));
    if (Number.isFinite(n)) {
      amountNum = n;
      amountDigits = cleaned.replace(".", "").replace(/^-/, "");
    }
  } else if (/^\d{2,}$/.test(qCompact) && !/[a-z]/.test(q)) {
    // bare digits that might be partial amount or date
    amountDigits = qCompact;
  }

  let monthToken: string | null = null;
  let monthNum: string | null = null;
  let yearToken: string | null = null;
  let dayToken: string | null = null;

  if (parts.length >= 1) {
    const mo = MONTH_ALIASES[parts[0]];
    if (mo) {
      monthToken = parts[0];
      monthNum = mo;
      if (parts.length >= 2) {
        const y = parts[1].replace(/\D/g, "");
        if (y) yearToken = y.length === 2 ? `20${y}` : y;
      }
    } else if (parts.length >= 2) {
      const day = parts[0].replace(/\D/g, "");
      const mo2 = MONTH_ALIASES[parts[1]];
      if (day && mo2) {
        dayToken = day.padStart(2, "0");
        monthNum = mo2;
        monthToken = parts[1];
        if (parts.length >= 3) {
          const y = parts[2].replace(/\D/g, "");
          if (y) yearToken = y.length === 2 ? `20${y}` : y;
        }
      }
    }
  }

  return {
    raw,
    q,
    qCompact,
    parts,
    amountNum,
    amountDigits,
    monthToken,
    monthNum,
    yearToken,
    dayToken,
  };
}

function matchIndexedRow(row: TxnSearchIndexRow, p: ParsedTxnQuery): boolean {
  const { q, qCompact } = p;

  // Fast paths: description / category / account / notes
  if (row.desc.includes(q)) return true;
  if (row.cat.includes(q)) return true;
  if (row.account && row.account.includes(q)) return true;
  if (row.notes && row.notes.includes(q)) return true;
  if (row.monzoType && row.monzoType.includes(q)) return true;

  // Date
  if (row.date.includes(q)) return true;
  if (qCompact && row.dateCompact.includes(qCompact)) return true;
  if (row.dateUk.includes(q)) return true;
  // "apr 2026" style without full monthLabel
  if (p.monthNum) {
    if (row.m === p.monthNum) {
      if (!p.yearToken && !p.dayToken) return true;
      if (p.yearToken && row.y.startsWith(p.yearToken) && !p.dayToken) return true;
      if (p.dayToken && row.d === p.dayToken) {
        if (!p.yearToken || row.y.startsWith(p.yearToken)) return true;
      }
    }
  }
  // month abbreviation inside query e.g. "apr"
  if (p.parts.length === 1 && p.monthNum && row.m === p.monthNum) return true;
  const mi = Number(row.m);
  if (mi >= 1 && mi <= 12 && MONTH_LABELS[mi] && q.includes(MONTH_LABELS[mi])) {
    if (q.length <= 3 || row.y && q.includes(row.y)) {
      // "apr" alone already handled; "apr2026" compact
      if (qCompact.includes(MONTH_LABELS[mi]) && qCompact.includes(row.y)) {
        return true;
      }
    }
  }

  // Amount (no toLocaleString)
  if (row.amountFixed.includes(q) || row.amountInt.includes(q)) return true;
  if (p.amountNum != null) {
    if (Math.abs(row.amountAbs - p.amountNum) < 0.005) return true;
  }
  if (p.amountDigits) {
    const dig = row.amountFixed.replace(".", "");
    if (dig.includes(p.amountDigits) || row.amountInt.includes(p.amountDigits)) {
      return true;
    }
  }

  return false;
}

/**
 * True if free-text query matches the transaction.
 * Prefer searchBankTransactions / indexed search for bulk queries.
 */
export function matchBankTransactionSearch(
  t: BankTransaction,
  query: string,
  opts?: { accountLabel?: string },
): boolean {
  const p = parseTxnSearchQuery(query);
  if (!p) return true;
  const index = buildTxnSearchIndex([t], () => opts?.accountLabel ?? "");
  return matchIndexedRow(index[0], p);
}

/** Filter + newest-first using a prebuilt index (fast path). */
export function searchTxnIndex(
  index: TxnSearchIndexRow[],
  query: string,
  opts?: { limit?: number },
): BankTransaction[] {
  const p = parseTxnSearchQuery(query);
  if (!p) return [];
  const out: BankTransaction[] = [];
  for (let i = 0; i < index.length; i++) {
    if (matchIndexedRow(index[i], p)) out.push(index[i].txn);
  }
  out.sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
  );
  if (opts?.limit != null) return out.slice(0, opts.limit);
  return out;
}

/** Filter + newest-first sort. */
export function searchBankTransactions(
  txns: BankTransaction[],
  query: string,
  opts?: { accountLabel?: (accountId: string) => string; limit?: number },
): BankTransaction[] {
  const p = parseTxnSearchQuery(query);
  if (!p) return [];
  const index = buildTxnSearchIndex(txns, opts?.accountLabel);
  return searchTxnIndex(index, query, { limit: opts?.limit });
}
