/** A made-up tracker for Demo mode: one let flat, one holiday let, one consultancy. */

import { emptyTaxTrackerSettings, taxEntryId, type TaxEntry } from "@investment-tracker/core";
import type { TaxTrackerBook } from "@/features/tax/lib/taxTrackerStore";

const BANDS = {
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

type Line = [string, string, "income" | "expense", string, string, number, string];

const LINES: Line[] = [
  ["2026-05-01", "Garden Flat", "income", "Rent", "May rent", 1100, "Agent statement"],
  ["2026-06-01", "Garden Flat", "income", "Rent", "June rent", 1100, "Agent statement"],
  ["2026-06-01", "Garden Flat", "expense", "Management fees", "Letting fee 10% plus VAT", 132, "Agent statement"],
  ["2026-06-12", "Garden Flat", "expense", "Mortgage interest", "Mortgage interest, Q1", 840, "Lender statement"],
  ["2026-07-31", "Holiday Let", "income", "Rent", "July bookings", 1850, "Booking payout"],
  ["2026-07-31", "Holiday Let", "expense", "Cleaning", "Guest cleans, July", 240, "Cleaner invoice"],
  ["2026-08-02", "Holiday Let", "expense", "Linens and furnishings", "Replacement towels", 64.5, "Receipt"],
  ["2026-07-20", "Consulting", "income", "Consultancy (self-employed)", "Invoice 14", 9800, "Bank"],
  ["2026-08-20", "Consulting", "expense", "Office, phone and software", "Laptop software", 120, "Receipt"],
];

export function demoTaxTrackerBook(): TaxTrackerBook {
  const settings = {
    ...emptyTaxTrackerSettings(),
    years: [
      {
        id: "2026-27",
        label: "2026-27",
        bands: BANDS,
        people: [
          { person: "alex" as const, salary: 62000, interest: 300, paymentsOnAccount: 0, paymentsOnAccountNote: "", financeBroughtForward: 0 },
          { person: "sam" as const, salary: 0, interest: 0, paymentsOnAccount: 1500, paymentsOnAccountNote: "31 Jan and 31 Jul 2027", financeBroughtForward: 0 },
        ],
      },
    ],
    streams: [
      { name: "Consulting", type: "self-employed" as const, owners: { sam: 1 }, where: "Self-employment pages (SA103)." },
      { name: "Garden Flat", type: "property" as const, owners: { alex: 0.5, sam: 0.5 }, where: "UK property pages (SA105), split by ownership share." },
      { name: "Holiday Let", type: "property" as const, owners: { alex: 0.5, sam: 0.5 }, where: "UK property pages (SA105)." },
    ],
    stillNeeded: [{ id: "need-1", text: "Mortgage interest statement for Q2", done: false }],
  };
  const entries: TaxEntry[] = LINES.map(([date, stream, kind, category, description, amount, source]) => {
    const fields = { year: "2026-27", date, stream, kind, category, description, amount, source };
    return { ...fields, id: taxEntryId(fields), by: "hand" };
  });
  return { settings, entries };
}
