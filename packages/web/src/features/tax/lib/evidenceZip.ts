/**
 * The evidence pack for one tax year: every original receipt and statement,
 * filed in a folder per stream, plus Entries.csv (each line and the file
 * behind it) and Totals.csv (by stream and category). Built in the browser
 * after the originals are decrypted, as a plain zip with no compression
 * (photos and PDFs are already compressed).
 */

import type { TaxEntry, TaxSoFar, TaxTrackerSettings } from "@investment-tracker/core";

export type EvidenceOriginal = { name: string; type: string; bytes: Uint8Array };
type ZipItem ={ path: string; bytes: Uint8Array };

// ---- zip (stored, no compression) ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip archive of the items, file names in UTF-8. */
export function zipStore(items: ZipItem[], when = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | Math.floor(when.getSeconds() / 2);
  const date = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const item of items) {
    const name = enc.encode(item.path);
    const crc = crc32(item.bytes);
    const size = item.bytes.length;
    const head = new Uint8Array(30 + name.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); // names are UTF-8
    h.setUint16(8, 0, true); // stored
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, size, true);
    h.setUint32(22, size, true);
    h.setUint16(26, name.length, true);
    head.set(name, 30);
    local.push(head, item.bytes);

    const dir = new Uint8Array(46 + name.length);
    const d = new DataView(dir.buffer);
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(6, 20, true);
    d.setUint16(8, 0x0800, true);
    d.setUint16(10, 0, true);
    d.setUint16(12, time, true);
    d.setUint16(14, date, true);
    d.setUint32(16, crc, true);
    d.setUint32(20, size, true);
    d.setUint32(24, size, true);
    d.setUint16(28, name.length, true);
    d.setUint32(42, offset, true);
    dir.set(name, 46);
    central.push(dir);
    offset += head.length + size;
  }
  const dirSize = central.reduce((a, p) => a + p.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, items.length, true);
  e.setUint16(10, items.length, true);
  e.setUint32(12, dirSize, true);
  e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + dirSize + 22);
  let at = 0;
  for (const p of [...local, ...central, end]) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---- what goes in the pack ----

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "text/plain": "txt",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
};

/** Names a phone or scanner gives a file, which say nothing about it. */
const CAMERA_NAME = /^(img|image|photo|pxl|dsc|dcim|scan|screenshot|whatsapp image)\b|^(img|pxl|dsc)_|^[\d\s_-]+$/i;

/** Safe on Windows, macOS and iPhone Files: no reserved characters, not too long. */
export function safeName(s: string, max = 80): string {
  const clean = s
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return (clean.slice(0, max).trim() || "file").replace(/[. ]+$/, "");
}

function extOf(o: EvidenceOriginal): string {
  return EXT[o.type] ?? (/\.([a-z0-9]{2,5})$/i.exec(o.name)?.[1]?.toLowerCase() || "bin");
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(rows: (string | number)[][]): Uint8Array {
  // The byte-order mark lets Excel read the £ signs.
  return new TextEncoder().encode(`﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`);
}

const byDate = (a: TaxEntry, b: TaxEntry) => a.date.localeCompare(b.date) || a.stream.localeCompare(b.stream);

/** Everything else the page holds for the year, for the full record. */
type TaxRecord = {
  exportedAt: string;
  /** Lines still waiting in Check these: not counted, but their evidence is included. */
  waiting: TaxEntry[];
  settings: TaxTrackerSettings;
  figures: TaxSoFar;
};

/**
 * The pack's files. `originals` holds each file that loaded, by id; an entry
 * whose original is missing or was never kept says so in Entries.csv. With a
 * `record`, it also carries the waiting lines, the year's settings and tax
 * figures as JSON, and instructions for a model to check it all again.
 */
export function evidenceItems(
  yearLabel: string,
  entries: TaxEntry[],
  originals: Map<string, EvidenceOriginal>,
  record?: TaxRecord,
): ZipItem[] {
  const root = safeName(`Tax evidence ${yearLabel}`);
  const sorted = [...entries].sort(byDate);
  const waiting = [...(record?.waiting ?? [])].sort(byDate);
  const all = [...sorted, ...waiting];
  const used = new Set<string>();
  const pathOf = new Map<string, string>();
  const items: ZipItem[] = [];

  for (const e of all) {
    if (!e.fileId || pathOf.has(e.fileId)) continue;
    const o = originals.get(e.fileId);
    if (!o) continue;
    const lines = all.filter((x) => x.fileId === e.fileId);
    const streams = [...new Set(lines.map((x) => x.stream))];
    const folder = safeName(streams.length === 1 ? streams[0]! || "No stream" : "Several streams");
    // A one-line receipt is named by what it was; a statement keeps its own
    // name, unless that is a camera's (IMG_1234), when the supplier says more.
    const own = o.name.replace(/\.[^.]+$/, "");
    const base =
      lines.length === 1
        ? `${e.date} ${e.description || e.category}`
        : `${e.date} ${CAMERA_NAME.test(own) && e.source ? e.source : own}`;
    const ext = extOf(o);
    let name = `${safeName(base)}.${ext}`;
    for (let n = 2; used.has(`${folder}/${name}`.toLowerCase()); n++) name = `${safeName(base)} (${n}).${ext}`;
    used.add(`${folder}/${name}`.toLowerCase());
    pathOf.set(e.fileId, `${folder}/${name}`);
    items.push({ path: `${root}/${folder}/${name}`, bytes: o.bytes });
  }

  const evidence = (e: TaxEntry) =>
    e.fileId ? (pathOf.get(e.fileId) ?? "original couldn't be loaded") : e.by === "import" ? "none (brought over from the earlier tracker)" : "none kept";
  items.unshift({
    path: `${root}/Entries.csv`,
    bytes: csv([
      ["Date", "Stream", "Income or expense", "Category", "Description", "Amount (£)", "Source", "Evidence file"],
      ...sorted.map((e) => [e.date, e.stream, e.kind, e.category, e.description, e.amount.toFixed(2), e.source, evidence(e)]),
    ]),
  });

  const totals = new Map<string, { stream: string; kind: string; category: string; total: number; count: number }>();
  for (const e of sorted) {
    const k = `${e.stream}\u0000${e.kind}\u0000${e.category}`;
    const t = totals.get(k) ?? { stream: e.stream, kind: e.kind, category: e.category, total: 0, count: 0 };
    t.total += e.amount;
    t.count += 1;
    totals.set(k, t);
  }
  const rows = [...totals.values()].sort(
    (a, b) => a.stream.localeCompare(b.stream) || (a.kind === b.kind ? 0 : a.kind === "income" ? -1 : 1) || a.category.localeCompare(b.category),
  );
  items.splice(1, 0, {
    path: `${root}/Totals.csv`,
    bytes: csv([
      ["Stream", "Income or expense", "Category", "Total (£)", "Entries"],
      ...rows.map((t) => [t.stream, t.kind, t.category, (Math.round(t.total * 100) / 100).toFixed(2), t.count]),
    ]),
  });
  if (!record) return items;

  let at = 2;
  if (waiting.length) {
    items.splice(at++, 0, {
      path: `${root}/Waiting for a check.csv`,
      bytes: csv([
        ["Date", "Stream", "Income or expense", "Category", "Description", "Amount (£)", "Source", "Evidence file", "Why it was held"],
        ...waiting.map((e) => [e.date, e.stream, e.kind, e.category, e.description, e.amount.toFixed(2), e.source, evidence(e), e.check ?? ""]),
      ]),
    });
  }
  const row = (e: TaxEntry) => ({ ...e, evidenceFile: e.fileId ? (pathOf.get(e.fileId) ?? null) : null });
  const { years, ...shared } = record.settings;
  const json = {
    about: `Wealth OS tax tracker record for ${yearLabel}, exported ${record.exportedAt}. Amounts in pounds; expenses are positive. Figures are estimates from what was recorded, not tax advice.`,
    taxYear: yearLabel,
    exportedAt: record.exportedAt,
    settings: { ...shared, year: years.find((y) => y.id === yearLabel) ?? null },
    figures: record.figures,
    entries: sorted.map(row),
    waitingForCheck: waiting.map(row),
    files: [...pathOf.entries()].map(([id, path]) => ({ id, path, name: originals.get(id)!.name, type: originals.get(id)!.type })),
  };
  items.splice(at++, 0, { path: `${root}/Tax record.json`, bytes: new TextEncoder().encode(JSON.stringify(json, null, 2)) });
  items.splice(at, 0, { path: `${root}/How to verify (for an AI model).md`, bytes: new TextEncoder().encode(verifyGuide(yearLabel)) });
  return items;
}

/** Instructions to hand a model with the zip, so it can re-check every line against the originals. */
function verifyGuide(yearLabel: string): string {
  return `# Re-checking the ${yearLabel} tax record

You are checking a household's record of property and self-employment income
and expenses for the UK tax year ${yearLabel} (6 April to 5 April). It was built
by an AI reader from receipts and statements, so it may contain mistakes.

## What is in this folder

- \`Tax record.json\`: the full record. \`entries\` are the accepted lines that
  count; \`waitingForCheck\` were held by the reader and do not count yet.
  Each line has \`evidenceFile\` (its original, relative to this folder) or
  null. \`settings\` holds the streams, owners' shares, categories and the
  year's rates; \`figures\` is the tax the site worked out from \`entries\`.
- \`Entries.csv\`, \`Totals.csv\`, \`Waiting for a check.csv\`: the same, as tables.
- One folder per stream with the original receipts and statements.

## What to check

1. For every original, read it and list each income or cost it shows. Compare
   with the lines whose \`evidenceFile\` is that file:
   - amount (costs include VAT; a statement's Gross column), date and kind;
   - stream (which property or business) and category;
   - lines in the record that the original does not show, and items on the
     original missing from the record.
2. Letting agent statements: an opening balance, balance brought forward,
   closing balance or payment to the landlord is never income or a cost. Rent
   less the costs should equal the payment to the landlord.
3. Look for the same cost recorded twice, within a file or across files (the
   same rent period appearing on two statements).
4. Lines with no original: say whether they look plausible; they can't be proven.
5. For each \`waitingForCheck\` line, say whether it should be accepted, fixed
   (and how) or removed.
6. Recompute \`Totals.csv\` from \`entries\` and report any difference.

## How to answer

A table of problems, one row each: file, date, description, what the record
says, what the original says, and the fix. Then a short list of anything you
could not read. Do not give tax advice; only check the figures against the
evidence.
`;
}
