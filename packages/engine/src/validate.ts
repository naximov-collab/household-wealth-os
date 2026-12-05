import * as XLSX from "xlsx";
import type { AccountId, RawTransaction } from "./types.js";
import { toIsoDate } from "./dates.js";
import { isTradeRef } from "./canonical.js";
import {
  decodeHlText,
  inferHlCsvAccountDetail,
  parseCsvRows,
} from "./parseHl.js";

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  message: string;
  /** Optional location hint */
  where?: string;
}

export interface FileValidationOptions {
  /** Max upload size in bytes (default 15 MB) */
  maxBytes?: number;
  /** Reject re-import of identical file hash */
  previousFileHash?: string | null;
  /** If true, identical file hash is an error; else warning (default warning) */
  rejectDuplicateFile?: boolean;
}

export interface WorkbookParseResult {
  transactions: RawTransaction[];
  sheetNames: string[];
  issues: ValidationIssue[];
  stats: {
    isaRows: number;
    sippRows: number;
    tradeRows: number;
    duplicateRows: number;
    rowsMissingDate: number;
    rowsMissingValue: number;
  };
}

const EXPECTED_HEADERS = [
  "trade date",
  "settle date",
  "reference",
  "description",
  "unit cost",
  "quantity",
  "value",
];

const MAX_DEFAULT = 15 * 1024 * 1024;

function issue(
  severity: ValidationSeverity,
  code: string,
  message: string,
  where?: string,
): ValidationIssue {
  return { severity, code, message, where };
}

/** PK.. ZIP signature used by .xlsx */
function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

/** OLE Compound File magic used by legacy .xls */
function isOleMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

/**
 * Validate file name, size, and binary magic before parsing.
 * Throws never — returns issues (errors block import at caller).
 */
export function validateUploadFile(
  file: { name: string; size: number; type?: string },
  bytes: Uint8Array,
  options: FileValidationOptions = {},
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const maxBytes = options.maxBytes ?? MAX_DEFAULT;
  const name = (file.name || "").trim();
  const lower = name.toLowerCase();

  if (!name) {
    issues.push(issue("error", "FILE_NAME_EMPTY", "File has no name."));
  }

  if (file.size <= 0 || bytes.length === 0) {
    issues.push(issue("error", "FILE_EMPTY", "File is empty."));
  }

  if (file.size > maxBytes || bytes.length > maxBytes) {
    issues.push(
      issue(
        "error",
        "FILE_TOO_LARGE",
        `File is too large (${formatMb(file.size)}). Maximum is ${formatMb(maxBytes)}.`,
      ),
    );
  }

  const isCsv = lower.endsWith(".csv");
  const extOk =
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    lower.endsWith(".xlsm") ||
    isCsv;
  if (name && !extOk) {
    issues.push(
      issue(
        "error",
        "FILE_EXT",
        `Unsupported file extension. Use an HL export as .xlsx, .xls, or .csv. Got “${name}”.`,
      ),
    );
  }

  if (bytes.length >= 4 && !isCsv) {
    const zip = isZipMagic(bytes);
    const ole = isOleMagic(bytes);
    if (!zip && !ole) {
      issues.push(
        issue(
          "error",
          "FILE_MAGIC",
          "File does not look like an Excel workbook (expected .xlsx ZIP or .xls binary). It may be corrupted or the wrong type (e.g. CSV renamed to .xlsx).",
        ),
      );
    }
    if (lower.endsWith(".xlsx") && ole) {
      issues.push(
        issue(
          "warning",
          "FILE_EXT_MISMATCH",
          "Extension is .xlsx but contents look like legacy .xls — parsing may still work.",
        ),
      );
    }
    if (lower.endsWith(".xls") && zip) {
      issues.push(
        issue(
          "warning",
          "FILE_EXT_MISMATCH",
          "Extension is .xls but contents look like .xlsx — parsing may still work.",
        ),
      );
    }
  }

  const mime = (file.type || "").toLowerCase();
  const mimeOk = isCsv
    ? !mime ||
      mime.includes("csv") ||
      mime.includes("text") ||
      mime.includes("excel") ||
      mime.includes("octet-stream")
    : !mime ||
      mime.includes("sheet") ||
      mime.includes("excel") ||
      mime.includes("octet-stream") ||
      mime.includes("zip");
  if (mime && !mimeOk) {
    issues.push(
      issue(
        "warning",
        "FILE_MIME",
        `Unexpected MIME type “${file.type}”. Continuing if the file is a valid HL export.`,
      ),
    );
  }

  return issues;
}

function formatMb(n: number): string {
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function cellNum(v: unknown): number | null {
  if (v == null || v === "" || v === "n/a") return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function headerScore(row: unknown[]): number {
  const joined = row
    .map((c) => (c == null ? "" : String(c).toLowerCase()))
    .join(" | ");
  let score = 0;
  for (const h of EXPECTED_HEADERS) {
    if (joined.includes(h)) score += 1;
  }
  return score;
}

function findHeaderRow(rows: unknown[][], searchMax = 15): number {
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(rows.length, searchMax); i++) {
    const s = headerScore(rows[i] ?? []);
    if (s > bestScore) {
      bestScore = s;
      best = i;
    }
  }
  return bestScore >= 4 ? best : -1;
}

function parseDataRows(
  rows: unknown[][],
  headerIdx: number,
  account: AccountId,
  issues: ValidationIssue[],
): RawTransaction[] {
  const out: RawTransaction[] = [];
  const header = (rows[headerIdx] ?? []).map((c) =>
    c == null ? "" : String(c).toLowerCase(),
  );

  // Column indices by header keywords (flexible order)
  const idx = {
    trade: header.findIndex((h) => h.includes("trade") && h.includes("date")),
    settle: header.findIndex((h) => h.includes("settle")),
    ref: header.findIndex((h) => h.includes("reference")),
    desc: header.findIndex((h) => h.includes("description")),
    unit: header.findIndex((h) => h.includes("unit") && h.includes("cost")),
    qty: header.findIndex((h) => h.includes("quantity")),
    value: header.findIndex((h) => h.includes("value")),
  };

  // Fallback to classic HL layout A–G
  const col = {
    trade: idx.trade >= 0 ? idx.trade : 0,
    settle: idx.settle >= 0 ? idx.settle : 1,
    ref: idx.ref >= 0 ? idx.ref : 2,
    desc: idx.desc >= 0 ? idx.desc : 3,
    unit: idx.unit >= 0 ? idx.unit : 4,
    qty: idx.qty >= 0 ? idx.qty : 5,
    value: idx.value >= 0 ? idx.value : 6,
  };

  if (idx.trade < 0 || idx.desc < 0 || idx.value < 0) {
    issues.push(
      issue(
        "warning",
        "HEADER_PARTIAL",
        `${account}: could not fully match column headers — using default HL column order.`,
        account,
      ),
    );
  }

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const trade = row[col.trade];
    const desc = row[col.desc];
    if ((trade == null || trade === "") && (desc == null || desc === "")) continue;

    // Skip summary / junk rows
    const descStr = desc != null ? String(desc).trim() : "";
    if (/^portfolio summary$/i.test(descStr)) continue;
    if (/^client name/i.test(descStr)) continue;

    out.push({
      account,
      tradeDate: toIsoDate(trade),
      settleDate: toIsoDate(row[col.settle]),
      reference: row[col.ref] != null ? String(row[col.ref]) : "",
      description: descStr,
      unitCostP: cellNum(row[col.unit]),
      quantity: cellNum(row[col.qty]),
      valueGbp: cellNum(row[col.value]),
    });
  }
  return out;
}

function rowFingerprint(t: RawTransaction): string {
  return [
    t.account,
    t.tradeDate ?? "",
    t.reference,
    t.description,
    t.quantity ?? "",
    t.valueGbp ?? "",
  ].join("|");
}

function looksLikeTextBytes(bytes: Uint8Array): boolean {
  if (isZipMagic(bytes) || isOleMagic(bytes)) return false;
  const n = Math.min(bytes.length, 256);
  if (n === 0) return false;
  let printable = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127) || b >= 160) {
      printable += 1;
    }
  }
  return printable / n > 0.85;
}

function emptyStats() {
  return {
    isaRows: 0,
    sippRows: 0,
    tradeRows: 0,
    duplicateRows: 0,
    rowsMissingDate: 0,
    rowsMissingValue: 0,
  };
}

function parseAndValidateHlCsv(
  bytes: Uint8Array,
  csvAccount?: AccountId,
): WorkbookParseResult {
  const issues: ValidationIssue[] = [];
  const text = decodeHlText(bytes);
  const rows = parseCsvRows(text);
  if (!rows.length) {
    issues.push(issue("error", "NO_TRANSACTIONS", "CSV is empty."));
    return { transactions: [], sheetNames: ["CSV"], issues, stats: emptyStats() };
  }

  const headerIdx = findHeaderRow(rows);
  if (headerIdx < 0) {
    issues.push(
      issue(
        "error",
        "HEADER_NOT_FOUND",
        "Could not find a header row with Trade date / Description / Value columns. Use the HL website Portfolio Summary / activity CSV.",
      ),
    );
    return { transactions: [], sheetNames: ["CSV"], issues, stats: emptyStats() };
  }

  const detail = inferHlCsvAccountDetail(text);
  let account: AccountId;
  if (detail.confident && detail.account) {
    account = detail.account;
  } else if (csvAccount === "ISA" || csvAccount === "SIPP") {
    account = csvAccount;
    issues.push(
      issue(
        "warning",
        "ACCOUNT_CONFIRMED",
        `This CSV does not say whether it is the ISA or the SIPP. Rows were imported as ${account}, as confirmed.`,
      ),
    );
  } else {
    issues.push(
      issue(
        "error",
        "ACCOUNT_UNCONFIRMED",
        "This Hargreaves Lansdown CSV does not say whether it is the ISA or the SIPP. A short export often has no fee line. Choose the account and import again — it is not assumed to be the ISA.",
      ),
    );
    return { transactions: [], sheetNames: ["CSV"], issues, stats: emptyStats() };
  }
  const parsed = parseDataRows(rows, headerIdx, account, issues);
  return finaliseTransactions(parsed, issues, {
    isaRows: account === "ISA" ? parsed.length : 0,
    sippRows: account === "SIPP" ? parsed.length : 0,
    sheetNames: ["CSV"],
  });
}

function finaliseTransactions(
  transactions: RawTransaction[],
  issues: ValidationIssue[],
  extra: { isaRows: number; sippRows: number; sheetNames: string[] },
): WorkbookParseResult {
  let rowsMissingDate = 0;
  let rowsMissingValue = 0;
  let tradeRows = 0;
  for (const t of transactions) {
    if (isTradeRef(t.reference)) tradeRows += 1;
    if (!t.tradeDate) rowsMissingDate += 1;
    if (t.valueGbp == null && isTradeRef(t.reference)) rowsMissingValue += 1;
  }

  if (rowsMissingDate > 0) {
    issues.push(
      issue(
        "warning",
        "ROWS_MISSING_DATE",
        `${rowsMissingDate} row(s) have no parseable trade date.`,
      ),
    );
  }
  if (rowsMissingValue > 0) {
    issues.push(
      issue(
        "warning",
        "ROWS_MISSING_VALUE",
        `${rowsMissingValue} trade row(s) have no Value (£).`,
      ),
    );
  }

  const seen = new Map<string, number>();
  let duplicateRows = 0;
  const dupSamples: string[] = [];
  for (const t of transactions) {
    const fp = rowFingerprint(t);
    const n = (seen.get(fp) ?? 0) + 1;
    seen.set(fp, n);
    if (n === 2) {
      duplicateRows += 1;
      if (dupSamples.length < 5) {
        dupSamples.push(
          `${t.account} ${t.tradeDate ?? "?"} ${t.reference || "(no ref)"} ${t.description.slice(0, 40)}`,
        );
      }
    } else if (n > 2) {
      duplicateRows += 1;
    }
  }

  const refSeen = new Map<string, number>();
  let dupRefs = 0;
  for (const t of transactions) {
    if (!isTradeRef(t.reference)) continue;
    const key = `${t.account}|${t.reference}`;
    const n = (refSeen.get(key) ?? 0) + 1;
    refSeen.set(key, n);
    if (n === 2) dupRefs += 1;
  }

  if (duplicateRows > 0) {
    issues.push(
      issue(
        "warning",
        "DUPLICATE_ROWS",
        `${duplicateRows} duplicate row(s) detected (same account, date, reference, description, qty, value). Duplicates are kept once for processing — review export if unexpected. Examples: ${dupSamples.join("; ")}`,
      ),
    );
  }
  if (dupRefs > 0) {
    issues.push(
      issue(
        "warning",
        "DUPLICATE_TRADE_REFS",
        `${dupRefs} buy/sell reference(s) appear more than once in the same account.`,
      ),
    );
  }

  const unique: RawTransaction[] = [];
  const kept = new Set<string>();
  for (const t of transactions) {
    const fp = rowFingerprint(t);
    if (kept.has(fp)) continue;
    kept.add(fp);
    unique.push(t);
  }

  if (unique.length === 0 && !issues.some((i) => i.severity === "error")) {
    issues.push(
      issue(
        "error",
        "NO_TRANSACTIONS",
        "No transaction rows found after validation. Confirm this is an HL transaction history export.",
      ),
    );
  }

  if (tradeRows === 0 && unique.length > 0) {
    issues.push(
      issue(
        "warning",
        "NO_TRADES",
        "No buy/sell trade references (B…/S…) found — file may be cash-only or a different export type.",
      ),
    );
  }

  return {
    transactions: unique,
    sheetNames: extra.sheetNames,
    issues,
    stats: {
      isaRows: extra.isaRows,
      sippRows: extra.sippRows,
      tradeRows,
      duplicateRows,
      rowsMissingDate,
      rowsMissingValue,
    },
  };
}

/**
 * Parse workbook with structural validation, row checks, and in-file duplicate detection.
 */
export function parseAndValidateWorkbook(
  data: ArrayBuffer | Uint8Array,
  options?: { csvAccount?: AccountId },
): WorkbookParseResult {
  const issues: ValidationIssue[] = [];
  const bytes =
    data instanceof ArrayBuffer ? new Uint8Array(data) : data;

  if (looksLikeTextBytes(bytes)) {
    return parseAndValidateHlCsv(bytes, options?.csvAccount);
  }

  let wb: XLSX.WorkBook;
  try {
    const namesOnly = XLSX.read(bytes, { type: "array", bookSheets: true });
    const allNames = namesOnly.SheetNames ?? [];
    const wanted = allNames.filter((n) => {
      const u = n.trim().toUpperCase();
      return u === "ISA" || u === "SIPP";
    });
    if (wanted.length === 0) {
      issues.push(
        issue(
          "error",
          "SHEETS_MISSING",
          `Expected sheet named “ISA” and/or “SIPP”. Found: ${allNames.join(", ") || "(none)"}.`,
        ),
      );
      return {
        transactions: [],
        sheetNames: allNames,
        issues,
        stats: {
          isaRows: 0,
          sippRows: 0,
          tradeRows: 0,
          duplicateRows: 0,
          rowsMissingDate: 0,
          rowsMissingValue: 0,
        },
      };
    }
    wb = XLSX.read(bytes, {
      type: "array",
      cellDates: true,
      sheets: wanted,
    });
  } catch (e) {
    issues.push(
      issue(
        "error",
        "PARSE_FAIL",
        `Could not open workbook: ${e instanceof Error ? e.message : String(e)}`,
      ),
    );
    return {
      transactions: [],
      sheetNames: [],
      issues,
      stats: {
        isaRows: 0,
        sippRows: 0,
        tradeRows: 0,
        duplicateRows: 0,
        rowsMissingDate: 0,
        rowsMissingValue: 0,
      },
    };
  }

  const sheetNames = wb.SheetNames ?? [];
  if (sheetNames.length === 0) {
    issues.push(issue("error", "NO_SHEETS", "Workbook has no sheets."));
  }

  const hasIsa = sheetNames.some((n) => n.trim().toUpperCase() === "ISA");
  const hasSipp = sheetNames.some((n) => n.trim().toUpperCase() === "SIPP");

  if (!hasIsa && !hasSipp) {
    issues.push(
      issue(
        "error",
        "SHEETS_MISSING",
        `Expected sheet named “ISA” and/or “SIPP”. Found: ${sheetNames.join(", ") || "(none)"}.`,
      ),
    );
  } else {
    if (!hasIsa) {
      issues.push(
        issue("warning", "SHEET_ISA_MISSING", "No “ISA” sheet — only SIPP will be imported."),
      );
    }
    if (!hasSipp) {
      issues.push(
        issue("warning", "SHEET_SIPP_MISSING", "No “SIPP” sheet — only ISA will be imported."),
      );
    }
  }

  const transactions: RawTransaction[] = [];

  const loadAccount = (name: "ISA" | "SIPP") => {
    const sheetKey = sheetNames.find((n) => n.trim().toUpperCase() === name);
    if (!sheetKey) return 0;
    const sheet = wb.Sheets[sheetKey];
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: null,
      raw: true,
    }) as unknown[][];
    if (!rows.length) {
      issues.push(issue("warning", "SHEET_EMPTY", `${name} sheet is empty.`, name));
      return 0;
    }
    const headerIdx = findHeaderRow(rows);
    if (headerIdx < 0) {
      issues.push(
        issue(
          "error",
          "HEADER_NOT_FOUND",
          `${name}: could not find a header row with Trade date / Description / Value columns.`,
          name,
        ),
      );
      return 0;
    }
    const parsed = parseDataRows(rows, headerIdx, name, issues);
    transactions.push(...parsed);
    return parsed.length;
  };

  const isaRows = hasIsa ? loadAccount("ISA") : 0;
  const sippRows = hasSipp ? loadAccount("SIPP") : 0;

  return finaliseTransactions(transactions, issues, {
    isaRows,
    sippRows,
    sheetNames,
  });
}

export function hasBlockingErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}
