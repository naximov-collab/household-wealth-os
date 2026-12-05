/**
 * Tax tracker: income and expenses per stream (a let property or
 * self-employment), each owned in shares by the household's people, totalled
 * into the tax each person should set aside so far. Ported from the
 * household's earlier tracker page, with its constants made settings.
 *
 * An estimate from entries recorded so far, not a full-year forecast and not
 * tax advice. England and Wales rates.
 */

import type { PersonId } from "./types";

export type TaxEntryKind = "income" | "expense";
export type TaxEntrySource = "import" | "ai" | "hand";

export interface TaxEntry {
  id: string;
  /** Tax year id, e.g. "2026-27". */
  year: string;
  /** ISO date. */
  date: string;
  stream: string;
  kind: TaxEntryKind;
  category: string;
  description: string;
  /** £; negative for a credit or refund. */
  amount: number;
  /** Where the figure came from: a statement, receipt, order number, "Alex, 3 Nov". */
  source: string;
  /** Stored original file, when there is one. */
  fileId?: string;
  by: TaxEntrySource;
  addedAt?: string;
  /** Why a person should confirm it; it doesn't count until they do. */
  check?: string;
}

export type TaxStreamType = "property" | "self-employed";

export interface TaxStream {
  name: string;
  type: TaxStreamType;
  /** Ownership shares, summing to 1, e.g. { alex: 0.5, sam: 0.5 }. */
  owners: Partial<Record<PersonId, number>>;
  /** Where it goes on the return. */
  where: string;
}

export interface TaxBands {
  personalAllowance: number;
  basicBand: number;
  additionalFrom: number;
  taperFrom: number;
  propertyAllowance: number;
  class4Lower: number;
  class4Upper: number;
  basicRate: number;
  higherRate: number;
  additionalRate: number;
  class4MainRate: number;
  class4UpperRate: number;
  financeCreditRate: number;
}

export interface TaxTrackerPerson {
  person: PersonId;
  /** Salary taxed through PAYE: the tracker counts only the extra tax on top. */
  salary: number;
  /** Savings interest: counts only towards the £100k allowance taper. */
  interest: number;
  /** Payments on account already set for this year. */
  paymentsOnAccount: number;
  paymentsOnAccountNote: string;
  /** Unused mortgage interest relief brought forward. */
  financeBroughtForward: number;
}

export interface TaxTrackerYear {
  id: string;
  label: string;
  bands: TaxBands;
  people: TaxTrackerPerson[];
}

export interface TaxStillNeeded {
  id: string;
  text: string;
  done: boolean;
}

export interface TaxTrackerSettings {
  years: TaxTrackerYear[];
  streams: TaxStream[];
  /** Expense category that is a finance cost (a 20% credit, not a deduction). */
  financeCategory: string;
  categories: {
    income: string[];
    property: string[];
    selfEmployed: string[];
  };
  stillNeeded: TaxStillNeeded[];
}

export const BANDS_2026_27: TaxBands = {
  personalAllowance: 12570,
  basicBand: 37700,
  additionalFrom: 125140,
  taperFrom: 100000,
  propertyAllowance: 1000,
  class4Lower: 12570,
  class4Upper: 50270,
  basicRate: 0.2,
  higherRate: 0.4,
  additionalRate: 0.45,
  class4MainRate: 0.06,
  class4UpperRate: 0.02,
  financeCreditRate: 0.2,
};

/** HMRC SA105 property groupings, as the categories each property entry carries. */
const PROPERTY_EXPENSE_CATEGORIES = [
  "Management fees",
  "Booking platform fees",
  "Cleaning",
  "Guest consumables",
  "Utilities",
  "Insurance",
  "Repairs and maintenance",
  "Linens and furnishings",
  "Advertising and marketing",
  "Legal and professional fees",
  "Travel",
  "Mortgage interest",
  "Other allowable expenses",
];

/** HMRC SA103 self-employment expense groupings. */
const SELF_EMPLOYED_EXPENSE_CATEGORIES = [
  "Office, phone and software",
  "Travel",
  "Professional fees",
  "Advertising and marketing",
  "Training",
  "Bank and finance charges",
  "Other allowable expenses",
];

const INCOME_CATEGORIES = ["Rent", "Consultancy (self-employed)", "Other income"];

export function emptyTaxTrackerSettings(): TaxTrackerSettings {
  return {
    years: [],
    streams: [],
    financeCategory: "Mortgage interest",
    categories: {
      income: [...INCOME_CATEGORIES],
      property: [...PROPERTY_EXPENSE_CATEGORIES],
      selfEmployed: [...SELF_EMPLOYED_EXPENSE_CATEGORIES],
    },
    stillNeeded: [],
  };
}

/** Income tax on non-savings income, with the allowance tapered £1 per £2 of adjusted net income over the taper. */
export function incomeTax(nonSavings: number, adjustedNet: number, b: TaxBands): number {
  const pa =
    adjustedNet > b.taperFrom
      ? Math.max(0, b.personalAllowance - (adjustedNet - b.taperFrom) / 2)
      : b.personalAllowance;
  const taxable = Math.max(0, nonSavings - pa);
  const basic = Math.min(taxable, b.basicBand);
  const higher = Math.min(Math.max(0, taxable - b.basicBand), b.additionalFrom - b.basicBand);
  const additional = Math.max(0, taxable - b.additionalFrom);
  return basic * b.basicRate + higher * b.higherRate + additional * b.additionalRate;
}

/** Class 4 National Insurance on self-employed profit. */
export function class4(profit: number, b: TaxBands): number {
  return (
    b.class4MainRate * Math.max(0, Math.min(profit, b.class4Upper) - b.class4Lower) +
    b.class4UpperRate * Math.max(0, profit - b.class4Upper)
  );
}

type PropertyOption = "actual" | "allowance";

/** Actual expenses (with the finance credit) or the property allowance, for one person's share. */
function propertyOptions(income: number, expenses: number, finance: number, b: TaxBands) {
  const actualProfit = Math.max(0, income - expenses);
  return [
    { option: "actual" as PropertyOption, profit: actualProfit, credit: b.financeCreditRate * Math.min(finance, actualProfit) },
    { option: "allowance" as PropertyOption, profit: Math.max(0, income - b.propertyAllowance), credit: 0 },
  ];
}

export interface StreamTotal {
  stream: TaxStream;
  income: number;
  expenses: number;
  net: number;
  count: number;
}

export interface PersonTaxSoFar {
  person: PersonId;
  selfEmployedProfit: number;
  propertyIncome: number;
  propertyExpenses: number;
  financeCosts: number;
  option: PropertyOption;
  propertyProfit: number;
  financeCredit: number;
  /** Income tax after the finance credit (extra over PAYE salary when there is one). */
  incomeTax: number;
  class4: number;
  total: number;
  paymentsOnAccount: number;
  paymentsOnAccountNote: string;
  stillToCover: number;
}

export interface TaxSoFar {
  year: TaxTrackerYear | null;
  streams: StreamTotal[];
  people: PersonTaxSoFar[];
  total: number;
  entries: number;
}

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

function streamTotals(entries: TaxEntry[], streams: TaxStream[]): StreamTotal[] {
  return streams.map((stream) => {
    const mine = entries.filter((e) => e.stream === stream.name);
    const income = sum(mine.filter((e) => e.kind === "income").map((e) => e.amount));
    const expenses = sum(mine.filter((e) => e.kind === "expense").map((e) => e.amount));
    return { stream, income, expenses, net: income - expenses, count: mine.length };
  });
}

/** Each person's tax to set aside from the year's entries so far. */
export function taxSoFar(allEntries: TaxEntry[], settings: TaxTrackerSettings, yearId: string): TaxSoFar {
  const year = settings.years.find((y) => y.id === yearId) ?? null;
  const entries = allEntries.filter((e) => e.year === yearId && !e.check);
  const streams = streamTotals(entries, settings.streams);
  if (!year) return { year, streams, people: [], total: 0, entries: entries.length };
  const b = year.bands;
  const fin = settings.financeCategory;

  const people = year.people.map((p): PersonTaxSoFar => {
    let se = 0;
    let propInc = 0;
    let propExp = 0;
    let propFin = 0;
    for (const e of entries) {
      const stream = settings.streams.find((s) => s.name === e.stream);
      const share = stream?.owners[p.person] ?? 0;
      if (!stream || share === 0) continue;
      const amt = e.amount * share;
      if (stream.type === "self-employed") se += e.kind === "income" ? amt : -amt;
      else if (e.kind === "income") propInc += amt;
      else if (e.category === fin) propFin += amt;
      else propExp += amt;
    }
    const base = incomeTax(p.salary, p.salary + p.interest, b);
    const nic = class4(se, b);
    const best = propertyOptions(propInc, propExp, propFin + p.financeBroughtForward, b)
      .map((o) => {
        const extra = incomeTax(p.salary + se + o.profit, p.salary + p.interest + se + o.profit, b) - base;
        return { ...o, tax: Math.max(0, extra - o.credit) };
      })
      .sort((x, y) => x.tax - y.tax)[0]!;
    const total = best.tax + nic;
    return {
      person: p.person,
      selfEmployedProfit: se,
      propertyIncome: propInc,
      propertyExpenses: propExp,
      financeCosts: propFin,
      option: best.option,
      propertyProfit: best.profit,
      financeCredit: best.credit,
      incomeTax: best.tax,
      class4: nic,
      total,
      paymentsOnAccount: p.paymentsOnAccount,
      paymentsOnAccountNote: p.paymentsOnAccountNote,
      stillToCover: Math.max(0, total - p.paymentsOnAccount),
    };
  });
  return { year, streams, people, total: sum(people.map((p) => p.total)), entries: entries.length };
}

/** Expense categories that fit a stream. */
export function expenseCategoriesFor(settings: TaxTrackerSettings, streamName: string): string[] {
  const stream = settings.streams.find((s) => s.name === streamName);
  return stream?.type === "self-employed" ? settings.categories.selfEmployed : settings.categories.property;
}

/** Stable id from an entry's fields (FNV-1a), so the same entry imported twice is one entry. */
export function taxEntryId(e: Omit<TaxEntry, "id" | "by" | "fileId" | "addedAt">, salt = ""): string {
  const text = [e.year, e.date, e.stream, e.kind, e.category, e.description, e.amount.toFixed(2), e.source, salt].join("|");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `tax-${h.toString(16).padStart(8, "0")}`;
}
