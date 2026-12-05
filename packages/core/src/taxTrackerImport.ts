/**
 * Reads the earlier tracker page's "Export JSON" file (constants + entries)
 * into tax tracker settings and entries. Deterministic, no AI: the same file
 * gives the same ids, so importing it twice adds nothing.
 */

import {
  BANDS_2026_27,
  emptyTaxTrackerSettings,
  taxEntryId,
  type TaxEntry,
  type TaxEntryKind,
  type TaxStream,
  type TaxTrackerSettings,
} from "./taxTracker";

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

/** True when the parsed JSON looks like the earlier tracker's export. */
function isTrackerExport(data: unknown): boolean {
  return isObj(data) && isObj(data.constants) && Array.isArray(data.entries);
}

export interface TrackerImport {
  settings: TaxTrackerSettings;
  entries: TaxEntry[];
  skipped: number;
}

export function readTrackerExport(data: unknown): TrackerImport | null {
  if (!isTrackerExport(data)) return null;
  const root = data as Json;
  const c = root.constants as Json;
  const tax = isObj(c.TAX) ? c.TAX : {};
  const bands = {
    ...BANDS_2026_27,
    personalAllowance: num(tax.pa, BANDS_2026_27.personalAllowance),
    basicBand: num(tax.basicBand, BANDS_2026_27.basicBand),
    additionalFrom: num(tax.addStart, BANDS_2026_27.additionalFrom),
    taperFrom: num(tax.taperStart, BANDS_2026_27.taperFrom),
    propertyAllowance: num(tax.propAllowance, BANDS_2026_27.propertyAllowance),
    class4Lower: num(tax.c4Lower, BANDS_2026_27.class4Lower),
    class4Upper: num(tax.c4Upper, BANDS_2026_27.class4Upper),
  };
  const financeBf = isObj(c.FINANCE_BF) ? c.FINANCE_BF : {};
  const propertyNames = Array.isArray(c.PROPERTY_STREAMS) ? c.PROPERTY_STREAMS.map((s) => str(s)) : [];
  const streamNames = Array.isArray(c.STREAMS) ? c.STREAMS.map((s) => str(s)).filter(Boolean) : [];
  const where = isObj(c.WHERE) ? c.WHERE : {};

  const streams: TaxStream[] = streamNames.map((name) =>
    propertyNames.includes(name)
      ? { name, type: "property", owners: { alex: 0.5, sam: 0.5 }, where: str(where[name]) }
      : { name, type: "self-employed", owners: { sam: 1 }, where: str(where[name]) },
  );

  const years = (Array.isArray(c.YEARS) ? c.YEARS : []).filter(isObj).map((y) => {
    const id = str(y.value);
    const current = id === "2026-27";
    return {
      id,
      label: str(y.label, id),
      bands: { ...bands },
      people: [
        {
          person: "alex" as const,
          salary: num(c.ALEX_SALARY),
          interest: num(c.ALEX_INTEREST),
          paymentsOnAccount: 0,
          paymentsOnAccountNote: "",
          financeBroughtForward: current ? num(financeBf.alex) : 0,
        },
        {
          person: "sam" as const,
          salary: 0,
          interest: 0,
          paymentsOnAccount: current ? num(c.SAM_POA) : 0,
          paymentsOnAccountNote: current ? "31 Jan and 31 Jul 2027" : "",
          financeBroughtForward: current ? num(financeBf.sam) : 0,
        },
      ],
    };
  });

  const stillNeeded = (Array.isArray(root.stillNeeded) ? root.stillNeeded : [])
    .filter(isObj)
    .map((s, i) => ({ id: `need-${i + 1}`, text: str(s.text), done: s.done === true }))
    .filter((s) => s.text);

  const settings: TaxTrackerSettings = {
    ...emptyTaxTrackerSettings(),
    years,
    streams,
    financeCategory: str(c.FINANCE_CATEGORY, "Mortgage interest"),
    stillNeeded,
  };

  const seen = new Map<string, number>();
  const entries: TaxEntry[] = [];
  let skipped = 0;
  for (const raw of root.entries as unknown[]) {
    if (!isObj(raw)) {
      skipped++;
      continue;
    }
    const kind = raw.kind === "income" || raw.kind === "expense" ? (raw.kind as TaxEntryKind) : null;
    const amount = num(raw.amount, NaN);
    const fields = {
      year: str(raw.year),
      date: str(raw.date),
      stream: str(raw.stream),
      kind: kind ?? "expense",
      category: str(raw.category),
      description: str(raw.description),
      amount,
      source: str(raw.source),
    };
    if (!kind || !Number.isFinite(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(fields.date) || !fields.stream || !fields.year) {
      skipped++;
      continue;
    }
    const base = taxEntryId(fields);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    entries.push({ ...fields, id: n === 0 ? base : taxEntryId(fields, String(n)), by: "import" });
  }
  // Categories the file used that the defaults lack stay selectable.
  for (const e of entries) {
    const list =
      e.kind === "income"
        ? settings.categories.income
        : streams.find((s) => s.name === e.stream)?.type === "self-employed"
          ? settings.categories.selfEmployed
          : settings.categories.property;
    if (!list.includes(e.category)) list.push(e.category);
  }
  return { settings, entries, skipped };
}
