/**
 * Drop-in reading for the tax tracker: turns a file or a typed line into
 * proposed entries. Photos are shrunk and spreadsheets turned into text here,
 * so the Worker only relays to the reader; PDFs go as they are.
 */

import { taxEntryId, type TaxEntry, type TaxTrackerSettings } from "@investment-tracker/core";
import { apiBase } from "@/shared/apiBase";
import { taxYearOfDate } from "@/features/tax/lib/taxYear";

const MAX_SIDE = 2000;

export interface ReadLine {
  date: string;
  stream: string;
  kind: "income" | "expense";
  category: string;
  description: string;
  amount: number;
  source: string;
  check: boolean;
  why?: string;
}

export type Prepared =
  | { kind: "text"; text: string; name?: string; keep?: { bytes: Uint8Array; type: string } }
  | { kind: "image"; dataUrl: string; name: string; keep: { bytes: Uint8Array; type: string } }
  | { kind: "pdf"; blob: Blob; name: string; keep: { bytes: Uint8Array; type: string } };

async function shrinkImage(file: File): Promise<{ dataUrl: string; bytes: Uint8Array }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("This browser can't read photos.");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { dataUrl, bytes };
}

export async function prepareFile(file: File): Promise<Prepared> {
  const name = file.name || "file";
  const lower = name.toLowerCase();
  if (file.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/.test(lower)) {
    const { dataUrl, bytes } = await shrinkImage(file);
    return { kind: "image", dataUrl, name, keep: { bytes, type: "image/jpeg" } };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.type === "application/pdf" || lower.endsWith(".pdf")) {
    return { kind: "pdf", blob: file, name, keep: { bytes, type: "application/pdf" } };
  }
  if (/\.(xlsx|xls)$/.test(lower)) {
    const XLSX = await import("xlsx");
    const book = XLSX.read(bytes, { type: "array" });
    const text = book.SheetNames.map((s) => `Sheet ${s}:\n${XLSX.utils.sheet_to_csv(book.Sheets[s]!)}`).join("\n\n");
    return { kind: "text", text, name, keep: { bytes, type: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } };
  }
  if (file.type.startsWith("text/") || /\.(csv|txt|tsv)$/.test(lower)) {
    return { kind: "text", text: new TextDecoder().decode(bytes), name, keep: { bytes, type: file.type || "text/csv" } };
  }
  throw new Error(`${name}: send a photo, PDF, CSV or spreadsheet.`);
}

/** What the reader needs to know: streams, categories and recent filings to learn from. */
export function readerContext(settings: TaxTrackerSettings, entries: TaxEntry[], today: string) {
  const recent = [...entries]
    .filter((e) => !e.check)
    .sort((a, b) => ((a.addedAt ?? a.date) < (b.addedAt ?? b.date) ? 1 : -1));
  // One example per supplier or source, newest first.
  const seen = new Set<string>();
  const examples = [];
  for (const e of recent) {
    const key = `${e.stream}|${e.category}|${e.source.split(/[,\d]/)[0]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    examples.push({ stream: e.stream, kind: e.kind, category: e.category, description: e.description, source: e.source });
    if (examples.length >= 40) break;
  }
  return {
    today,
    streams: settings.streams.map((s) => ({ name: s.name, type: s.type })),
    categories: settings.categories,
    examples,
  };
}

export async function readPrepared(p: Prepared, context: ReturnType<typeof readerContext>): Promise<{ items: ReadLine[]; note?: string }> {
  const form = new FormData();
  form.set("context", JSON.stringify(context));
  if (p.name) form.set("name", p.name);
  if (p.kind === "text") form.set("text", p.text);
  else if (p.kind === "image") form.set("image", p.dataUrl);
  else form.set("pdf", p.blob, p.name);
  const res = await fetch(`${apiBase()}/api/tax/read`, { method: "POST", body: form });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; items?: ReadLine[]; note?: string; error?: string } | null;
  if (!res.ok || !body?.ok) throw new Error(body?.error ?? "The reader could not read that just now. Try again.");
  return { items: body.items ?? [], note: body.note };
}

function sameLine(a: Pick<TaxEntry, "date" | "stream" | "amount">, b: Pick<TaxEntry, "date" | "stream" | "amount">) {
  return a.date === b.date && a.stream === b.stream && Math.abs(a.amount - b.amount) < 0.005;
}

/** Proposed lines as entries: confident ones count at once, the rest wait for a tap. */
export function linesToEntries(
  lines: ReadLine[],
  existing: TaxEntry[],
  fileId: string | undefined,
  years: string[],
  now = new Date().toISOString(),
): TaxEntry[] {
  const out: TaxEntry[] = [];
  lines.forEach((l, i) => {
    const fields = {
      year: taxYearOfDate(l.date),
      date: l.date,
      stream: l.stream,
      kind: l.kind,
      category: l.category,
      description: l.description,
      amount: l.amount,
      source: l.source,
    };
    const dup = [...existing, ...out].find((e) => sameLine(e, fields));
    const untracked = !years.includes(fields.year);
    const why = [
      l.why,
      dup ? `possible duplicate of "${dup.description}"` : null,
      untracked ? `the ${fields.year} tax year isn't set up here` : null,
    ]
      .filter(Boolean)
      .join("; ");
    out.push({
      ...fields,
      id: taxEntryId(fields, `${now}#${i}`),
      by: "ai",
      addedAt: now,
      ...(fileId ? { fileId } : {}),
      ...(l.check || dup || untracked || !l.stream || !l.category ? { check: why || "please check" } : {}),
    });
  });
  return out;
}
