import type { BankTransaction } from "./banking";
import {
  detectMonzoPot,
  isFlexFinancingMovement,
  isFlexPurchase,
  joinFlexHaystack,
} from "./bankFlex";
import { round2 } from "./money";
import { applyPaymentReferenceCleanup } from "./paymentReference";

export function newBankTxnId(): string {
  return `bt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface CsvImportResult {
  transactions: BankTransaction[];
  /** skippedZero + skippedBadDate */
  skipped: number;
  skippedZero: number;
  skippedBadDate: number;
  errors: string[];
}

export type BankCsvParsePlan = {
  accountId: string;
  sourceFile?: string;
  lines: string[];
  iDate: number;
  iName: number;
  iDesc: number;
  iAmount: number;
  iIn: number;
  iOut: number;
  iBal: number;
  iCat: number;
  iType: number;
  iNotes: number;
  /** Optional Tax / VAT column (some household exports). Folded into Flex matching. */
  iTax: number;
  iExtId: number;
  errors: string[];
};

/**
 * Locate columns for a bank CSV. Used by the sync parser and the
 * background importer (row slices with yields so the UI stays clickable).
 */
export function planBankCsvParse(
  text: string,
  accountId: string,
  sourceFile?: string,
): BankCsvParsePlan {
  const errors: string[] = [];
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const empty: BankCsvParsePlan = {
    accountId,
    sourceFile,
    lines,
    iDate: -1,
    iName: -1,
    iDesc: -1,
    iAmount: -1,
    iIn: -1,
    iOut: -1,
    iBal: -1,
    iCat: -1,
    iType: -1,
    iNotes: -1,
    iTax: -1,
    iExtId: -1,
    errors,
  };

  if (lines.length < 2) {
    errors.push("CSV has no data rows");
    return empty;
  }

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const idxExact = (names: string[]) =>
    header.findIndex((h) => names.includes(h));
  const idxContains = (names: string[]) =>
    header.findIndex((h) => names.some((n) => n.length >= 4 && h.includes(n)));
  const idx = (names: string[]) => {
    const e = idxExact(names);
    return e >= 0 ? e : idxContains(names);
  };

  const iDate = idx([
    "date",
    "created",
    "transaction date",
    "posted",
    "time",
    "settled",
  ]);
  const iName = idxExact([
    "name",
    "title",
    "merchant",
    "payee",
    "counter party",
    "counterparty",
  ]);
  const iDesc = idx([
    "description",
    "subtitle",
    "narrative",
    "details",
    "memo",
    "reference",
  ]);
  const iAmount = idxExact([
    "amount",
    "value",
    "transaction amount",
    "transaction value",
  ]);
  const iIn = idxExact(["money in", "credit", "paid in", "credits"]);
  const iOut = idxExact(["money out", "debit", "paid out", "debits"]);
  const iBal = idxExact(["balance", "running balance", "account balance"]);
  const iCat = idxExact(["category", "categories", "original category"]);
  const iType = idxExact(["type", "transaction type"]);
  const iNotes = idxExact(["notes and #tags", "notes", "note", "tags"]);
  const iTax = idxExact(["tax", "tax amount", "vat", "tax category"]);
  const iExtId = idxExact(["transaction id", "id", "transaction_id"]);

  if (iDate < 0) errors.push("No date column found");
  if (iName < 0 && iDesc < 0) {
    errors.push("No name/merchant or description column found");
  }
  if (iAmount < 0 && iIn < 0 && iOut < 0) {
    errors.push("No amount / money in / money out columns found");
  }

  return {
    accountId,
    sourceFile,
    lines,
    iDate,
    iName,
    iDesc,
    iAmount,
    iIn,
    iOut,
    iBal,
    iCat,
    iType,
    iNotes,
    iTax,
    iExtId,
    errors,
  };
}

/** Parse `lines[from, to)` (1 = first data row). */
export function parseBankCsvSlice(
  plan: BankCsvParsePlan,
  from: number,
  to: number,
): {
  transactions: BankTransaction[];
  skippedZero: number;
  skippedBadDate: number;
} {
  const transactions: BankTransaction[] = [];
  let skippedZero = 0;
  let skippedBadDate = 0;
  const start = Math.max(1, from);
  const end = Math.min(plan.lines.length, to);
  for (let r = start; r < end; r++) {
    const cols = splitCsvLine(plan.lines[r]);
    const dateRaw = cols[plan.iDate] ?? "";
    const date = normaliseDate(dateRaw);
    if (!date) {
      skippedBadDate++;
      continue;
    }
    const name = plan.iName >= 0 ? (cols[plan.iName] ?? "").trim() : "";
    const desc = plan.iDesc >= 0 ? (cols[plan.iDesc] ?? "").trim() : "";
    const type = plan.iType >= 0 ? (cols[plan.iType] ?? "").trim() : "";
    const notesRaw = plan.iNotes >= 0 ? (cols[plan.iNotes] ?? "").trim() : "";
    const taxRaw = plan.iTax >= 0 ? (cols[plan.iTax] ?? "").trim() : "";
    const notes = joinFlexHaystack(notesRaw, taxRaw);
    const externalId =
      plan.iExtId >= 0
        ? (cols[plan.iExtId] ?? "").trim() || undefined
        : undefined;
    let description = name || desc || "Transaction";
    if (
      name &&
      desc &&
      desc.toLowerCase() !== name.toLowerCase() &&
      desc.length > 2
    ) {
      if (
        desc.toLowerCase().includes(name.toLowerCase()) ||
        desc.length > name.length
      ) {
        description = name.length >= 3 ? `${name} · ${desc}` : desc;
      }
    }
    if (!name && type && description === "Flex") {
      description = `Flex · ${type}`;
    }

    let amount = 0;
    if (plan.iAmount >= 0) {
      amount = parseMoney(cols[plan.iAmount] ?? "0");
    } else {
      const inn = plan.iIn >= 0 ? parseMoney(cols[plan.iIn] ?? "0") : 0;
      const out = plan.iOut >= 0 ? parseMoney(cols[plan.iOut] ?? "0") : 0;
      const innN = Number.isFinite(inn) ? inn : 0;
      const outN = Number.isFinite(out) ? Math.abs(out) : 0;
      amount = round2(innN - outN);
    }
    if (!Number.isFinite(amount) || amount === 0) {
      skippedZero++;
      continue;
    }
    const balanceAfter =
      plan.iBal >= 0 ? parseMoney(cols[plan.iBal] ?? "") : undefined;
    const rawCat = plan.iCat >= 0 ? (cols[plan.iCat] ?? "").trim() : "";
    const pot = detectMonzoPot({
      monzoType: type,
      notes,
      description,
      sourceFile: plan.sourceFile,
    });
    let category = rawCat || undefined;
    if (
      isFlexFinancingMovement({
        notes,
        monzoType: type,
        amount,
        description,
        category,
      })
    ) {
      category = "Transfers";
    }
    transactions.push(
      applyPaymentReferenceCleanup({
        id: newBankTxnId(),
        accountId: plan.accountId,
        date,
        description,
        amount,
        balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : undefined,
        category,
        sourceFile: plan.sourceFile,
        externalId,
        monzoType: type || undefined,
        notes: notes || undefined,
        pot,
      }),
    );
  }
  return { transactions, skippedZero, skippedBadDate };
}

/**
 * Parse bank CSVs including generic UK exports and Monzo Data Export.
 *
 * Headers (case-insensitive):
 * - date / created / transaction date  (Monzo Search export uses `created`)
 * - name / title / merchant OR description / subtitle / narrative
 * - amount (signed) OR money in + money out
 * - optional: category / categories (Monzo), balance
 *
 * Date: YYYY-MM-DD, DD/MM/YYYY, or Monzo "DD/MM/YY, HH:MM".
 */
export function parseBankCsv(
  text: string,
  accountId: string,
  sourceFile?: string,
): CsvImportResult {
  const plan = planBankCsvParse(text, accountId, sourceFile);
  if (plan.errors.length) {
    return {
      transactions: [],
      skipped: Math.max(0, plan.lines.length - 1),
      skippedZero: 0,
      skippedBadDate: 0,
      errors: plan.errors,
    };
  }
  const slice = parseBankCsvSlice(plan, 1, plan.lines.length);
  slice.transactions.sort((a, b) => b.date.localeCompare(a.date));
  return {
    transactions: slice.transactions,
    skipped: slice.skippedZero + slice.skippedBadDate,
    skippedZero: slice.skippedZero,
    skippedBadDate: slice.skippedBadDate,
    errors: [],
  };
}

/** Guess Flex export vs current from row mix (for UI defaults). */
export function inferMonzoExportKind(
  txns: BankTransaction[],
): "flex" | "current" | "mixed" | "unknown" {
  if (!txns.length) return "unknown";
  let flex = 0;
  let current = 0;
  for (const t of txns.slice(0, 200)) {
    if (t.pot === "flex" || isFlexPurchase(t) || isFlexFinancingMovement(t)) {
      flex++;
    } else if (
      t.pot === "current" ||
      (t.monzoType ?? "").toLowerCase() === "card payment"
    ) {
      current++;
    }
  }
  if (flex > current * 2) return "flex";
  if (current > flex * 2) return "current";
  if (flex > 0 && current > 0) return "mixed";
  return flex > 0 ? "flex" : current > 0 ? "current" : "unknown";
}

/** Map bank-native category labels (Monzo / analysis workbook) → our taxonomy. */
export function mapExternalCategory(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const k = raw.trim().toLowerCase();
  const map: Record<string, string> = {
    groceries: "Groceries",
    "eating out": "Eating out",
    "eating out & takeaway": "Eating out",
    shopping: "Shopping",
    holidays: "Travel",
    "holidays & travel": "Travel",
    entertainment: "Entertainment",
    "entertainment & subscriptions": "Subscriptions",
    general: "Other",
    transport: "Transport",
    "transport & fuel": "Transport",
    bills: "Utilities",
    "utilities & bills": "Utilities",
    transfers: "Transfers",
    "internal transfers": "Transfers",
    expenses: "Other",
    income: "Income other",
    "housing & mortgage": "Housing",
    "loans & credit payments": "Other",
    insurance: "Insurance",
    "council tax & local": "Tax",
    "home improvement & diy": "Shopping",
    "health & pet": "Health",
    "business & tech": "Other",
    "fees & charges": "Other",
    "cash & atm": "Other",
    other: "Other",
    // Pots / internal — never recurring income
    savings: "Transfers",
    finances: "Transfers",
    finance: "Transfers",
    family: "Transfers",
  };
  return map[k] ?? raw;
}

/** Attach categories after import (avoids circular import with categoriseSpend). */
export function withCategories(
  txns: BankTransaction[],
  categorise: (t: BankTransaction) => BankTransaction,
): BankTransaction[] {
  return txns.map(categorise);
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQ = !inQ;
    } else if (c === "," && !inQ) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

function parseMoney(s: string): number {
  const cleaned = s.replace(/[£$,\s]/g, "").replace(/\((.*)\)/, "-$1");
  if (cleaned === "") return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

const MONTH_ABBR: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function normaliseDate(s: string): string | null {
  // Strip quotes; Monzo Search export: "04/08/26, 15:44" → take date before comma
  let t = s.trim().replace(/^["']|["']$/g, "");
  if (t.includes(",")) t = t.split(",")[0].trim();
  // Drop trailing time "04/08/26 15:44" or ISO time
  t = t.replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, "").trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);

  // NatWest / many UK banks: "05 Aug 2026" or "5 August 2026"
  const mdy = t.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{2,4})$/);
  if (mdy) {
    const day = Number(mdy[1]);
    const month = MONTH_ABBR[mdy[2].toLowerCase()];
    let y = Number(mdy[3]);
    if (y < 100) y += 2000;
    if (!month || day < 1 || day > 31) return null;
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  // UK DD/MM/YYYY (Monzo and most UK banks)
  const day = d;
  const month = mo;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
