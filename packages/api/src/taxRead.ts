/**
 * Tax tracker: read a receipt photo, a statement or a typed line with
 * Workers AI and return tax entries. The model proposes; the code checks every
 * line against the household's own streams and categories, and anything it
 * cannot vouch for comes back marked `check` for a person to confirm.
 *
 * Heavy lifting stays in the browser (shrinking photos, CSV/XLSX to text) so
 * this stays inside the free plan's CPU budget; PDFs go through toMarkdown.
 */
import { readOwnerStatement } from "./ownerStatement";

const TAX_READ_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

const MAX_TEXT = 60_000;
const MAX_ITEMS = 400;
const CONFIDENT = 0.7;
const CREDIT_WORDS = /refund|credit|rebate|reversal|reversed|cashback|returned/i;

export interface TaxReadStream {
  name: string;
  type: "property" | "self-employed";
}

export interface TaxReadExample {
  stream: string;
  kind: string;
  category: string;
  description: string;
  source: string;
}

export interface TaxReadContext {
  today: string;
  streams: TaxReadStream[];
  categories: { income: string[]; property: string[]; selfEmployed: string[] };
  examples: TaxReadExample[];
}

export interface TaxReadItem {
  date: string;
  stream: string;
  kind: "income" | "expense";
  category: string;
  description: string;
  amount: number;
  source: string;
  /** True when a person should confirm before it counts. */
  check: boolean;
  why?: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strs = (v: unknown, max = 60) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : []);

/** Untrusted context from the browser, cut down to what the prompt needs. */
export function readContext(raw: unknown): TaxReadContext | null {
  if (!isObj(raw) || typeof raw.today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.today)) return null;
  const streams = (Array.isArray(raw.streams) ? raw.streams : [])
    .filter(isObj)
    .map((s) => ({ name: String(s.name ?? "").slice(0, 80), type: s.type === "self-employed" ? ("self-employed" as const) : ("property" as const) }))
    .filter((s) => s.name)
    .slice(0, 20);
  if (!streams.length) return null;
  const cats = isObj(raw.categories) ? raw.categories : {};
  const examples = (Array.isArray(raw.examples) ? raw.examples : [])
    .filter(isObj)
    .slice(0, 40)
    .map((e) => ({
      stream: String(e.stream ?? "").slice(0, 80),
      kind: String(e.kind ?? "").slice(0, 10),
      category: String(e.category ?? "").slice(0, 60),
      description: String(e.description ?? "").slice(0, 160),
      source: String(e.source ?? "").slice(0, 80),
    }));
  return {
    today: raw.today,
    streams,
    categories: { income: strs(cats.income), property: strs(cats.property), selfEmployed: strs(cats.selfEmployed) },
    examples,
  };
}

export function systemPrompt(ctx: TaxReadContext): string {
  const streams = ctx.streams.map((s) => `- ${s.name} (${s.type === "property" ? "let property" : "self-employment"})`).join("\n");
  const examples = ctx.examples
    .map((e) => `- ${e.stream} | ${e.kind} | ${e.category} | ${e.description} | from: ${e.source}`)
    .join("\n");
  return [
    "You file a UK household's income and expenses for its self-assessment tax tracker.",
    `Today is ${ctx.today}. Resolve words like "yesterday" or "last Tuesday" from today.`,
    "",
    "Streams (use one of these names exactly):",
    streams,
    "",
    `Income categories: ${ctx.categories.income.join("; ")}`,
    `Property expense categories: ${ctx.categories.property.join("; ")}`,
    `Self-employment expense categories: ${ctx.categories.selfEmployed.join("; ")}`,
    "",
    "Entries already filed, to learn which stream and category this household uses for which supplier or agent:",
    examples || "- none yet",
    "",
    "Rules:",
    "- Return one item per separate income or cost. A letting agent or property manager statement gives the gross rent as income and each fee as its own expense, as in the examples.",
    "- Amounts are in pounds and include VAT. Expenses are positive numbers, even where a statement shows them as deductions; only a credit or refund against a cost is a negative expense.",
    "- Choose each line's category from that line's own description. Neighbouring lines often belong to different categories; never carry one line's category on to the next.",
    "- Dates as YYYY-MM-DD. Dates on UK documents are day first (21/11/2026 is 21 November).",
    "- For a typed or dictated note, source is \"Typed note\".",
    "- If nothing in the document or the examples says which stream it belongs to, set confidence below 0.7.",
    "- Ignore money moved to the owner, deposits held, opening and closing balances, and totals that repeat lines already listed. An opening balance or balance brought forward is money from an earlier statement, already filed then: it is never new rent.",
    "- Where a statement has Net, VAT and Gross columns, each cost is its Gross figure (net plus VAT). Every fee line is its own expense; check that rent minus all costs equals the payment to the landlord.",
    "- Use only dates and amounts printed in the document. Never invent a rent period or a date that isn't shown.",
    "- The date is when the money or cost happened; for a statement period with no date per line, use the statement date.",
    "- description: what it was, short and plain, keeping item names and any VAT split. source: the document, supplier and reference, e.g. \"Amazon 205-123\" or \"Tesco receipt, 9 Nov 2026\".",
    "- confidence: 0 to 1. Below 0.7 when the stream, category, amount or date is a guess, the currency is not pounds, or the text is unclear.",
    "- If there is nothing to file, return an empty items list.",
  ].join("\n");
}

const ITEM_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string" },
          stream: { type: "string" },
          kind: { type: "string", enum: ["income", "expense"] },
          category: { type: "string" },
          description: { type: "string" },
          amount: { type: "number" },
          source: { type: "string" },
          confidence: { type: "number" },
        },
        required: ["date", "stream", "kind", "category", "description", "amount", "source", "confidence"],
      },
    },
  },
  required: ["items"],
};

function pick(list: string[], v: unknown): string | null {
  if (typeof v !== "string") return null;
  const want = v.trim().toLowerCase();
  if (!want) return null;
  const exact = list.find((x) => x.toLowerCase() === want);
  if (exact) return exact;
  // "Consultancy" for "Consultancy (self-employed)": take it only when one name fits.
  const near = list.filter((x) => x.toLowerCase().includes(want) || want.includes(x.toLowerCase()));
  return near.length === 1 ? near[0]! : null;
}

/** ISO, or a UK day-first date (21/11/2026, 21-11-26), as YYYY-MM-DD; else "". */
export function isoDate(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim();
  let y: number, m: number, d: number;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const uk = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (uk) [d, m, y] = [Number(uk[1]), Number(uk[2]), Number(uk[3]!.length === 2 ? `20${uk[3]}` : uk[3])];
  else return "";
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return "";
  return t.toISOString().slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  return (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

/**
 * Statement lines that are never a new income or cost: balances carried
 * between statements and money paid out to the owner. An agent's statement
 * opens with last month's rent as the "Opening Balance"; left in, the model
 * files it as a second rent. Taken out before the model sees the text.
 */
const NOT_A_TRANSACTION =
  /\b(opening|closing)\s+balance\b|\b(brought|carried)\s+forward\b|\bbalance\s+[bc]\/f\b|\b[bc]\/fwd\b|\bpayments?\s+to\s+(the\s+)?(landlord|owner)\b|\b(landlord|owner)\s+payments?\b/i;

export function dropBalanceLines(text: string): string {
  // A very long line is a whole page run together; dropping it would lose real rows.
  return text
    .split(/\r?\n/)
    .filter((l) => l.length > 300 || !NOT_A_TRANSACTION.test(l))
    .join("\n");
}

/**
 * What an agent statement says it paid the owner, if it says. Income less
 * costs must come to this, so it checks the lines read from the statement.
 */
export function payoutOf(text: string): number | null {
  let total = 0;
  let found = false;
  for (const line of text.split(/\r?\n/)) {
    const m =/\bpayments?\s+to\s+(?:the\s+)?(?:landlord|owner)\b(.*)$/i.exec(line);
    const first = m?.[1]?.match(/\d{1,3}(?:,\d{3})+(?:\.\d{2})|\d+\.\d{2}/);
    if (!first) continue;
    total += Number(first[0].replace(/,/g, ""));
    found = true;
  }
  return found ? Math.round(total * 100) / 100 : null;
}

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Words in a source that name a document, not a supplier. */
const GENERIC = new Set(["typed", "note", "receipt", "invoice", "statement", "landlord", "order", "bill", "payment", "monthly", "the"]);

/**
 * Whether the text says which stream a line is for: the stream's own name
 * ("6 Poets Court"), or a supplier already filed to that stream ("Ashtons").
 * The model otherwise guesses a property for "paid the plumber £85".
 */
export function streamNamed(text: string, stream: string, examples: TaxReadExample[]): boolean {
  const t = flat(text);
  if (flat(stream) && t.includes(flat(stream))) return true;
  return examples.some((x) => {
    if (x.stream !== stream) return false;
    const supplier = x.source.split(/[\s,.:;()/-]+/).find((w) => w.length >= 4 && !/\d/.test(w) && !GENERIC.has(w.toLowerCase()));
    return !!supplier && t.includes(flat(supplier));
  });
}

/** Holds lines whose stream the text doesn't name, when there is more than one stream to choose from. */
function holdUnnamedStreams(items: TaxReadItem[], text: string, ctx: TaxReadContext): TaxReadItem[] {
  if (ctx.streams.length < 2) return items;
  return items.map((i) => {
    if (!i.stream || streamNamed(text, i.stream, ctx.examples)) return i;
    const why = `nothing in it says it's for ${i.stream}`;
    return { ...i, check: true, why: i.why ? `${i.why}, ${why}` : why };
  });
}

/** Holds every line of a statement whose lines don't come to what it paid out. */
function reconcile(items: TaxReadItem[], payout: number | null): TaxReadItem[] {
  if (payout === null || !items.some((i) => i.kind === "income")) return items;
  const net = items.reduce((a, i) => a + (i.kind === "income" ? i.amount : -i.amount), 0);
  if (Math.abs(net - payout) < 0.01) return items;
  const why = `these lines come to £${net.toFixed(2)} but the statement paid out £${payout.toFixed(2)}`;
  return items.map((i) => ({ ...i, check: true, why: i.why ? `${i.why}, ${why}` : why }));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Every date and money figure a document actually shows, to test the model's lines against. */
type Evidence = { dates: Set<string>; pence: Set<number> };

export function evidenceOf(text: string): Evidence {
  const dates = new Set<string>();
  const add = (d: string) => d && dates.add(d);
  for (const m of text.matchAll(/\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2}))\b/g)) add(isoDate(m[1]));
  const named = (d: string, mon: string, y: string) => {
    const m = MONTHS.indexOf(mon.slice(0, 3).toLowerCase());
    if (m >= 0) add(isoDate(`${y}-${m + 1}-${d}`));
  };
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/g)) named(m[1]!, m[2]!, m[3]!);
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g)) named(m[2]!, m[1]!, m[3]!);
  const pence = new Set<number>();
  for (const m of text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g)) {
    const n = Number(m[0].replace(/,/g, ""));
    if (Number.isFinite(n)) pence.add(Math.round(n * 100));
  }
  return { dates, pence };
}

/** The code's word on each proposed line: canonical names, sane numbers, a flag when unsure. */
export function checkItems(raw: unknown, ctx: TaxReadContext, evidence?: Evidence): TaxReadItem[] {
  const parsed = typeof raw === "string" ? safeJson(raw) : raw;
  const list = isObj(parsed) && Array.isArray(parsed.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
  const out: TaxReadItem[] = [];
  for (const r of list.slice(0, MAX_ITEMS)) {
    if (!isObj(r)) continue;
    const amount = typeof r.amount === "number" ? r.amount : Number(String(r.amount ?? "").replace(/[£,\s]/g, ""));
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) >= 1_000_000) continue;
    const why: string[] = [];
    const kind = r.kind === "income" ? "income" : "expense";
    const streamName = pick(ctx.streams.map((s) => s.name), r.stream);
    const stream = ctx.streams.find((s) => s.name === streamName);
    if (!streamName) why.push("stream not recognised");
    const cats =
      kind === "income" ? ctx.categories.income : stream?.type === "self-employed" ? ctx.categories.selfEmployed : ctx.categories.property;
    const category = pick(cats, r.category);
    if (!category) why.push("category not recognised");
    let date = isoDate(r.date);
    if (!date) {
      why.push("no clear date");
      date = ctx.today;
    } else if (dayDiff(date, ctx.today) > 31 || dayDiff(ctx.today, date) > 3 * 366) {
      why.push("date looks wrong");
    }
    // A figure or date the document doesn't show was worked out or made up by the model.
    if (evidence?.dates.size && r.date && isoDate(r.date) && !evidence.dates.has(date)) why.push("that date isn't in the document");
    if (evidence?.pence.size && !evidence.pence.has(Math.round(Math.abs(amount) * 100))) why.push("that amount isn't in the document");
    const confidence = typeof r.confidence === "number" ? r.confidence : 0;
    if (confidence < CONFIDENT) why.push("the reader was unsure");
    out.push({
      date,
      stream: streamName ?? "",
      kind,
      category: category ?? "",
      description: String(r.description ?? "").trim().slice(0, 200) || "Unlabelled line",
      amount: Math.round(amount * 100) / 100,
      source: String(r.source ?? "").trim().slice(0, 120),
      check: why.length > 0,
      ...(why.length ? { why: why.join(", ") } : {}),
    });
  }
  // A statement's deductions copied with their minus signs (the model does it
  // for some lines and not others): in a list of costs, a negative one is a
  // cost unless it says it is a refund or credit. A lone line keeps its sign.
  const expenses = out.filter((i) => i.kind === "expense");
  if (expenses.length >= 2) {
    for (const i of expenses) if (i.amount < 0 && !CREDIT_WORDS.test(i.description)) i.amount = -i.amount;
  }
  return out;
}

function safeJson(s: string): unknown {
  const m = s.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

export type TaxReadInput =
  | { kind: "text"; text: string; name?: string }
  | { kind: "image"; dataUrl: string; name?: string }
  | { kind: "pdf"; file: Blob; name: string };

interface TaxReadResult {
  items: TaxReadItem[];
  /** Plain note for the person, e.g. a scanned PDF with no text. */
  note?: string;
}

function reply(res: unknown): unknown {
  if (isObj(res) && "response" in res) return res.response;
  return res;
}

/**
 * Lines per call. The model writes about 15 tokens a second and 60 a line, a
 * call times out after about 2 minutes, and on long runs it starts copying the
 * previous line's category, so parts stay short and run side by side.
 */
const PART_LINES = 12;
const PART_CHARS = 1_500;
const MAX_PARTS = 25;
const AT_ONCE = 8;

/** Splits a long document into parts of whole lines, so each call stays quick. */
export function splitLines(text: string, lines = PART_LINES, chars = PART_CHARS): string[] {
  const parts: string[] = [];
  let cur: string[] = [];
  let size = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (cur.length && (cur.length >= lines || size + line.length > chars)) {
      parts.push(cur.join("\n"));
      cur = [];
      size = 0;
    }
    cur.push(line);
    size += line.length + 1;
  }
  if (cur.length) parts.push(cur.join("\n"));
  return parts;
}

const DATED = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}/;

/**
 * The lines before the first dated row (a title, an address, a column
 * header), repeated to later parts for context. Real rows are left out, so a
 * bank export's first transactions aren't sent again.
 */
export function headingOf(part: string): string {
  const lines = part.split(/\r?\n/);
  const firstRow = lines.findIndex((l) => DATED.test(l));
  return lines.slice(0, Math.min(4, firstRow < 0 ? 1 : firstRow)).join("\n");
}

/** The raw item list from one model reply, before any checks. */
function rawItems(res: unknown): unknown[] | null {
  const r = reply(res);
  const parsed = typeof r === "string" ? safeJson(r) : r;
  if (isObj(parsed) && Array.isArray(parsed.items)) return parsed.items;
  if (Array.isArray(parsed)) return parsed;
  return typeof r === "string" && r.length > 2000 ? null : [];
}

const TOO_LONG = "That was too long to read in one go. Split it (a page or a month at a time) and send the parts.";

export async function readTaxInput(ai: Ai, input: TaxReadInput, ctx: TaxReadContext): Promise<TaxReadResult> {
  const system = systemPrompt(ctx);
  const ask = (user: unknown, followUp: { role: string; content: string }[] = []) =>
    ai.run(TAX_READ_MODEL as keyof AiModels, {
      messages: [{ role: "system", content: system }, { role: "user", content: user }, ...followUp],
      response_format: { type: "json_schema", json_schema: ITEM_SCHEMA },
      max_tokens: 8192,
      temperature: 0,
    } as never);

  if (input.kind === "image") {
    const res = await ask([
      { type: "text", text: `Receipt or document photo${input.name ? ` "${input.name}"` : ""}. File every income or cost on it.` },
      { type: "image_url", image_url: { url: input.dataUrl } },
    ]);
    const list = rawItems(res);
    if (list === null) return { items: [], note: TOO_LONG };
    const items = checkItems({ items: list }, ctx);
    return items.length ? { items } : { items, note: "Nothing to file was found in that." };
  }

  let text: string;
  let label: string;
  if (input.kind === "pdf") {
    const conv = await ai.toMarkdown({ name: input.name, blob: input.file });
    text = conv.format === "markdown" ? conv.data.trim() : "";
    if (text.replace(/\s+/g, "").length < 40) {
      return { items: [], note: `${input.name} has no readable text (probably a scan). Send a photo of it instead.` };
    }
    label = `Document "${input.name}"`;
  } else {
    text = input.text;
    label = input.name ? `File "${input.name}"` : "Typed or dictated note";
  }

  // A short-let owner statement's table is read in code: the model can't follow its columns.
  if (input.kind === "pdf" || input.name) {
    const owner = readOwnerStatement(text, ctx, input.name ?? "Statement");
    if (owner) return owner;
  }

  // A document's lines are held to what it shows; a typed note ("yesterday") isn't.
  const evidence = input.kind === "pdf" || input.name ? evidenceOf(text) : undefined;
  const parts = splitLines(dropBalanceLines(text).slice(0, MAX_TEXT));
  if (parts.length > MAX_PARTS) return { items: [], note: TOO_LONG };
  const heading = parts.length > 1 ? headingOf(parts[0]!) : "";
  const prompts = parts.map((p, i) =>
    i === 0
      ? `${label}${parts.length > 1 ? ` (part 1 of ${parts.length})` : ""}:\n\n${p}`
      : `${label} (part ${i + 1} of ${parts.length}). It starts like this, for context only; those lines are filed from part 1:\n${heading}\n\nFile every income or cost in this part:\n\n${p}`,
  );

  // A few calls at a time: wall time, not CPU, so the free plan copes.
  const lists: (unknown[] | null)[] = new Array(prompts.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, prompts.length) }, async () => {
      while (next < prompts.length) {
        const i = next++;
        // One retry: a busy model sometimes times out on a part it reads fine next time.
        for (let attempt = 0; attempt < 2 && lists[i] === null; attempt++) {
          try {
            lists[i] = rawItems(await ask(prompts[i]));
          } catch (err) {
            if (prompts.length === 1 && attempt === 1) throw err;
          }
        }
      }
    }),
  );

  const missed = lists.flatMap((l, i) => (l === null ? [i + 1] : []));
  const payout = evidence ? payoutOf(text) : null;
  let checked = checkItems({ items: lists.flatMap((l) => l ?? []) }, ctx, evidence);

  // A statement that doesn't add up to its payout: first try leaving out lines
  // read twice (the same rent from the Net and Gross columns); then, for a
  // one-part statement, one more read told exactly what is wrong. Either is
  // kept only if it then adds up exactly.
  let dropped: TaxReadItem[] = [];
  const settle = (xs: TaxReadItem[]): boolean => {
    if (payout === null) return false;
    if (Math.abs(netOf(xs) - payout) < 0.01) {
      checked = xs;
      return true;
    }
    const d = dedupeToPayout(xs, payout);
    if (!d) return false;
    checked = d.kept;
    dropped = d.dropped;
    return true;
  };
  const net = netOf;
  if (payout !== null && !settle(checked) && prompts.length === 1 && lists[0]) {
    try {
      const again = rawItems(
        await ask(prompts[0], [
          { role: "assistant", content: JSON.stringify({ items: lists[0] }) },
          {
            role: "user",
            content: `Those lines come to £${net(checked).toFixed(2)} (income less costs), but the statement paid the landlord £${payout.toFixed(2)}. Read it again and return the full corrected list: one item per rent and one per fee, each fee at its Gross figure including VAT (never a separate VAT line), and no balances or payments to the landlord.`,
          },
        ]),
      );
      const fixed = again ? checkItems({ items: again }, ctx, evidence) : [];
      if (fixed.length) settle(fixed);
    } catch {
      // Keep the first reading; reconcile holds it for a check.
    }
  }
  const items = holdUnnamedStreams(reconcile(checked, payout), text, ctx);
  if (missed.length === prompts.length) return { items: [], note: prompts.length > 1 ? "The reader could not read that just now. Try again." : TOO_LONG };
  if (missed.length) {
    return {
      items,
      note: `${missed.length} of ${prompts.length} sections couldn't be read just now, so some lines are missing. Undo and drop it again.`,
    };
  }
  if (dropped.length) {
    const what = dropped.map((d) => `"${d.description}" £${d.amount.toFixed(2)}`).join(", ");
    return { items, note: `Left out ${what}: read twice, and the statement only adds up to its £${payout!.toFixed(2)} payout without it.` };
  }
  return items.length ? { items } : { items, note: "Nothing to file was found in that." };
}

const netOf = (xs: TaxReadItem[]) => xs.reduce((a, i) => a + (i.kind === "income" ? i.amount : -i.amount), 0);

/**
 * The model sometimes reads one line twice: the same rent from a statement's
 * Net and Gross columns, worded differently. When leaving out such twins (same
 * date, stream, kind and amount) makes the lines come exactly to the payout,
 * that is the reading; the fewest left out wins. Null when nothing fits.
 */
export function dedupeToPayout(items: TaxReadItem[], payout: number): { kept: TaxReadItem[]; dropped: TaxReadItem[] } | null {
  const key = (i: TaxReadItem) => `${i.date}|${i.stream}|${i.kind}|${i.amount.toFixed(2)}`;
  const seen = new Set<string>();
  const twins: number[] = [];
  items.forEach((i, n) => {
    if (seen.has(key(i))) twins.push(n);
    else seen.add(key(i));
  });
  if (!twins.length || twins.length > 10) return null;
  const masks = Array.from({ length: (1 << twins.length) - 1 }, (_, m) => m + 1).sort(
    (a, b) => a.toString(2).replace(/0/g, "").length - b.toString(2).replace(/0/g, "").length,
  );
  for (const mask of masks) {
    const out = new Set(twins.filter((_, b) => mask & (1 << b)));
    const kept = items.filter((_, n) => !out.has(n));
    if (Math.abs(netOf(kept) - payout) < 0.01) return { kept, dropped: items.filter((_, n) => out.has(n)) };
  }
  return null;
}
