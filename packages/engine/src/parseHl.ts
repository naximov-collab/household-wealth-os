import * as XLSX from "xlsx";
import type { AccountId, RawTransaction } from "./types.js";
import { toIsoDate } from "./dates.js";

function cellNum(v: unknown): number | null {
  if (v == null || v === "" || v === "n/a") return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Decode HL website CSV (UTF-8, or Windows-1252 when £ is not UTF-8). */
export function decodeHlText(bytes: Uint8Array): string {
  // Non-fatal is the default: bad bytes become U+FFFD, which triggers the fallback.
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (utf8.includes("\uFFFD")) {
    try {
      return new TextDecoder("windows-1252").decode(bytes);
    } catch {
      return utf8;
    }
  }
  return utf8.replace(/^\uFEFF/, "");
}

/** Quoted CSV (HL wraps every activity cell). */
export function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((x) => x.trim() !== "")) rows.push(row);
  }
  return rows;
}

export interface HlCsvAccountDetail {
  /** Set only when the file names exactly one of ISA or SIPP. */
  account: "ISA" | "SIPP" | null;
  confident: boolean;
}

/**
 * One-account website export. A fee line such as "HL SIPP" or
 * "Stocks & Shares ISA" decides the account. A short trade export often has
 * neither word — that is unknown, not an ISA.
 */
export function inferHlCsvAccountDetail(text: string): HlCsvAccountDetail {
  const t = text.toLowerCase();
  const sipp = /\bsipp\b/.test(t);
  const isa = /\bisa\b/.test(t);
  if (sipp && !isa) return { account: "SIPP", confident: true };
  if (isa && !sipp) return { account: "ISA", confident: true };
  return { account: null, confident: false };
}

/** Client name and number from the Portfolio Summary preamble, when present. */
export function readHlCsvIdentity(text: string): {
  clientName: string | null;
  clientNumber: string | null;
} {
  let clientName: string | null = null;
  let clientNumber: string | null = null;
  for (const row of parseCsvRows(text)) {
    const label = (row[0] ?? "").trim().toLowerCase().replace(/:$/, "");
    const value = (row[1] ?? "").trim();
    if (label === "trade date") break;
    if (!value) continue;
    if (label === "client name") clientName = value;
    else if (label === "client number") clientNumber = value;
  }
  return { clientName, clientNumber };
}

function parseSheet(
  rows: unknown[][],
  startRow0: number,
  account: AccountId,
): RawTransaction[] {
  const out: RawTransaction[] = [];
  for (let i = startRow0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const trade = row[0];
    const desc = row[3];
    if ((trade == null || trade === "") && (desc == null || desc === "")) continue;

    out.push({
      account,
      tradeDate: toIsoDate(trade),
      settleDate: toIsoDate(row[1]),
      reference: row[2] != null ? String(row[2]) : "",
      description: desc != null ? String(desc).trim() : "",
      unitCostP: cellNum(row[4]),
      quantity: cellNum(row[5]),
      valueGbp: cellNum(row[6]),
    });
  }
  return out;
}

/**
 * Load HL multi-sheet workbook (ISA + SIPP) from bytes (Node Buffer, Uint8Array, or ArrayBuffer).
 * Works in browser and Cloudflare Workers (no Node fs).
 */
export function parseHlWorkbook(
  data: ArrayBuffer | Uint8Array | { buffer: ArrayBufferLike },
): RawTransaction[] {
  const bytes =
    data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array((data as { buffer: ArrayBufferLike }).buffer);
  const namesOnly = XLSX.read(bytes, { type: "array", bookSheets: true });
  const wanted = (namesOnly.SheetNames ?? []).filter((n) => {
    const u = n.trim().toUpperCase();
    return u === "ISA" || u === "SIPP";
  });
  if (wanted.length === 0) return [];
  const wb = XLSX.read(bytes, {
    type: "array",
    cellDates: true,
    sheets: wanted,
  });
  const all: RawTransaction[] = [];

  const isaKey = wb.SheetNames.find((n) => n.trim().toUpperCase() === "ISA");
  if (isaKey) {
    const sheet = wb.Sheets[isaKey];
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: null,
      raw: true,
    }) as unknown[][];
    // Row 6 in 1-based Excel = index 5 is header; data from row 7 = index 6
    all.push(...parseSheet(rows, 6, "ISA"));
  }

  const sippKey = wb.SheetNames.find((n) => n.trim().toUpperCase() === "SIPP");
  if (sippKey) {
    const sheet = wb.Sheets[sippKey];
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: null,
      raw: true,
    }) as unknown[][];
    // Header row 1 = index 0; data from row 2 = index 1
    all.push(...parseSheet(rows, 1, "SIPP"));
  }

  return all;
}
