/**
 * Short-let owner statements (a property manager's month of bookings: total
 * price, payment fees, manager fee, VAT, cleaning, owner payout per stay)
 * are read here in code, not by the model. Their table comes out of a PDF one
 * cell per line, so the model can't tell which figure is which column. The
 * Totals row is read against the column headings, checked to add up to the
 * owner payout, and filed as one line per column for the month — the way the
 * household already files these statements.
 */
import type { TaxReadContext, TaxReadItem } from "./taxRead";

type Col = "price" | "fees" | "payout" | "manager" | "vat" | "cleaning" | "extraCleaning" | "owner";

const SEP = String.raw`[\s|*_]+`;
const words = (...w: string[]) => new RegExp(w.join(SEP), "gi");
const COLUMNS: [Col, RegExp][] = [
  ["price", words("total", "price")],
  ["fees", words("payment", "fees?")],
  ["payout", words("total", "payout")],
  ["manager", words("property", "manager", "payout")],
  ["vat", words("pm", "vat")],
  ["extraCleaning", words("additional", "cleaning", "fees?")],
  ["cleaning", words("cleaning", "fees?")],
  ["owner", words("owner", "payout")],
];

const MONEY = /-?\d{1,3}(?:,\d{3})+\.\d{2}\b|-?\d+\.\d{2}\b/g;
const money = (s: string) => Number(s.replace(/,/g, ""));
const DATE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MON = MONTH_NAMES.map((m) => m.slice(0, 3));
const iso = (m: RegExpMatchArray) => `${m[3]}-${m[2]}-${m[1]}`;
const pounds = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const round = (n: number) => Math.round(n * 100) / 100;

/** A statement of this kind: all the headings that only it has, and a Totals row. */
export function isOwnerStatement(text: string): boolean {
  return /property[\s|]+manager[\s|]+payout/i.test(text) && /owner[\s|]+payout/i.test(text) && /total[\s|]+price/i.test(text) && /\btotals?\b/i.test(text);
}

/** The money columns in the order the table shows them, or null if one is missing or out of place. */
function columnOrder(text: string): Col[] | null {
  // The table header starts at "Total price" and ends where the first figure sits.
  const start = text.search(words("total", "price"));
  if (start < 0) return null;
  const rest = text.slice(start);
  const firstFigure = rest.search(/\d+\.\d{2}\b/);
  let head = firstFigure < 0 ? rest : rest.slice(0, firstFigure);
  const found: [number, Col][] = [];
  for (const [col, re] of COLUMNS) {
    re.lastIndex = 0;
    const m = re.exec(head);
    if (!m) continue;
    found.push([m.index, col]);
    // Blank it so "Cleaning Fee" doesn't match inside "Additional cleaning fee".
    head = head.slice(0, m.index) + " ".repeat(m[0].length) + head.slice(m.index + m[0].length);
  }
  const order = found.sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  return ["price", "fees", "payout", "manager", "owner"].every((c) => order.includes(c as Col)) ? order : null;
}

/** The figures on the Totals row, from "Totals" to the next word, and how many booking rows sit above it. */
function totalsRow(text: string, columns: number): { figures: number[]; nights: number | null; stays: number | null } | null {
  const all = [...text.matchAll(/\btotals?\b/gi)];
  const tableStart = text.search(words("total", "price"));
  for (const t of all.reverse()) {
    const after = text.slice(t.index! + t[0].length);
    const stop = after.search(/[A-Za-z]{2,}/);
    const row = stop < 0 ? after : after.slice(0, stop);
    const figures = [...row.matchAll(MONEY)].map((m) => money(m[0]));
    if (figures.length < 4) continue;
    const nights = row.replace(MONEY, " ").match(/\b\d{1,3}\b/);
    const above = tableStart >= 0 && tableStart < t.index! ? (text.slice(tableStart, t.index).match(MONEY) ?? []).length : 0;
    const stays = above && above % columns === 0 ? above / columns : null;
    return { figures, nights: nights ? Number(nights[0]) : null, stays };
  }
  return null;
}

/** "Rich Property" from an earlier filing's "Rich Property revised statement, issued 6 Nov 2026". */
function agentName(ctx: TaxReadContext, stream: string): string | null {
  for (const e of ctx.examples) {
    if (e.stream !== stream) continue;
    const m = e.source.match(/^(.+?)\s+(?:revised\s+|owner\s+)?statement\b/i);
    if (m) return m[1]!.trim();
  }
  return null;
}

/** The property stream whose name's words ("Annex", "Airbnb") the statement shows most; none on a tie. */
function streamFor(text: string, ctx: TaxReadContext): string | null {
  const t = text.toLowerCase();
  const scored = ctx.streams
    .filter((s) => s.type === "property")
    .map((s) => ({ name: s.name, n: s.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && new RegExp(`\\b${w}\\b`).test(t)).length }))
    .filter((s) => s.n > 0)
    .sort((a, b) => b.n - a.n);
  return scored.length && (scored.length === 1 || scored[0]!.n > scored[1]!.n) ? scored[0]!.name : null;
}

/** A category from the stream's own past filings, else the first of the names given that exists. */
function categoryFor(ctx: TaxReadContext, stream: string, kind: "income" | "expense", like: RegExp, names: string[]): string {
  const list = kind === "income" ? ctx.categories.income : ctx.categories.property;
  const used = ctx.examples.find((e) => e.stream === stream && e.kind === kind && list.includes(e.category) && like.test(`${e.category} ${e.description}`));
  if (used) return used.category;
  for (const n of names) {
    const hit = list.find((c) => c.toLowerCase() === n.toLowerCase());
    if (hit) return hit;
  }
  return "";
}

type Result = { items: TaxReadItem[]; note?: string };

const NOT_READ =
  "This looks like a short-let owner statement, but its totals didn't add up the way they should, so nothing was filed. Add the month's lines by typing them, e.g. \"Annex November rent £1,711.42\".";

/** Lines for a short-let owner statement; null when the text isn't one. */
export function readOwnerStatement(text: string, ctx: TaxReadContext, fileName: string): Result | null {
  if (!isOwnerStatement(text)) return null;
  const order = columnOrder(text);
  const totals = order ? totalsRow(text, order.length) : null;
  if (!order || !totals || totals.figures.length !== order.length) return { items: [], note: NOT_READ };
  const v = Object.fromEntries(order.map((c, i) => [c, totals.figures[i]!])) as Record<Col, number>;
  const val = (c: Col) => v[c] ?? 0;

  // What the owner gets is the payout less the manager's fee, its VAT and cleaning.
  const owner = val("payout") - val("manager") - val("vat") - val("cleaning") - val("extraCleaning");
  if (Math.abs(owner - val("owner")) > 0.05) return { items: [], note: NOT_READ };

  const period = text.match(/\b(\d{2}\/\d{2}\/\d{4})\s*[-–]\s*(\d{2}\/\d{2}\/\d{4})\b/);
  const end = period ? period[2]!.match(DATE) : null;
  if (!period || !end) return { items: [], note: NOT_READ };
  const date = iso(end);
  const month = `${MONTH_NAMES[Number(end[2]) - 1]} ${end[3]}`;
  const afterPeriod = text.slice(period.index! + period[0].length).match(DATE);
  const issued = afterPeriod ? `${Number(afterPeriod[1])} ${MON[Number(afterPeriod[2]) - 1]} ${afterPeriod[3]}` : null;

  // The closing "Statement total" is the last figure; anything it takes off the owner payout isn't in the table.
  const figures = [...text.matchAll(MONEY)].map((m) => money(m[0]));
  const statementTotal = figures[figures.length - 1]!;
  const extras = round(val("owner") - statementTotal);

  const stream = streamFor(text, ctx) ?? "";
  const agent = stream ? agentName(ctx, stream) : null;
  const source = `${agent ? `${agent} statement` : fileName}${issued ? `, issued ${issued}` : ""}`.slice(0, 120);
  const { nights, stays } = totals;
  const stayWords = [stays ? `${stays} stay${stays === 1 ? "" : "s"}` : "", nights ? `${nights} nights` : ""].filter(Boolean).join(", ");

  const items: TaxReadItem[] = [];
  const add = (kind: "income" | "expense", category: string, description: string, amount: number, why?: string) => {
    if (Math.abs(amount) < 0.005) return;
    const reasons = [why, stream ? "" : "nothing in it says which property it's for", category ? "" : "category not recognised"].filter(Boolean);
    items.push({ date, stream, kind, category, description, amount: round(amount), source, check: reasons.length > 0, ...(reasons.length ? { why: reasons.join(", ") } : {}) });
  };
  const rent = categoryFor(ctx, stream, "income", /rent|rental/i, ["Rent"]);
  add("income", rent, `${month} bookings, gross rental revenue${stayWords ? ` (${stayWords})` : ""}`, val("price"));
  // Price less payment fees should be the payout; where it isn't, the gap is held for a person to explain.
  const gap = round(val("payout") - (val("price") - val("fees")));
  if (Math.abs(gap) >= 0.02) {
    const more = gap > 0;
    add(
      more ? "income" : "expense",
      more ? rent : categoryFor(ctx, stream, "expense", /platform|payment fee/i, ["Booking platform fees"]),
      `${month}: the statement's payout is ${pounds(Math.abs(gap))} ${more ? "more" : "less"} than its prices less payment fees`,
      Math.abs(gap),
      `the statement doesn't say what the ${pounds(Math.abs(gap))} is; check it`,
    );
  }
  add("expense", categoryFor(ctx, stream, "expense", /platform|payment fee/i, ["Booking platform fees"]), `Booking platform payment fees, ${month}`, val("fees"));
  add(
    "expense",
    categoryFor(ctx, stream, "expense", /management|manager/i, ["Management fees"]),
    `Property manager fee ${pounds(val("manager"))}${val("vat") ? ` plus VAT ${pounds(val("vat"))}` : ""}, ${month}`,
    val("manager") + val("vat"),
  );
  add("expense", categoryFor(ctx, stream, "expense", /clean/i, ["Cleaning"]), `Guest cleaning fees${stays ? `, ${stays} stays` : ""}, ${month}`, val("cleaning"));
  add("expense", categoryFor(ctx, stream, "expense", /clean/i, ["Cleaning"]), `Additional cleaning, ${month}`, val("extraCleaning"));
  if (extras > 0.01) {
    add("expense", "", `Expenses and extras taken off the ${month} payout`, extras, `the statement takes ${pounds(extras)} off the payout without itemising it; check what it was`);
  }

  const held = items.filter((i) => i.check).length;
  const note = `Read as a short-let owner statement for ${month} (owner payout ${pounds(statementTotal)}): ${items.length - held} lines filed${held ? `, ${held} held to check` : ""}.`;
  return { items, note };
}
