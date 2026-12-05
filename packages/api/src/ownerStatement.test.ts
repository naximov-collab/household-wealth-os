import { describe, expect, it } from "vitest";
import { isOwnerStatement, readOwnerStatement } from "./ownerStatement";
import { readContext, readTaxInput, type TaxReadContext } from "./taxRead";

// A made-up short-let owner statement, laid out the way a PDF comes out: one
// table cell per line, labels and their values apart. Three stays; the third
// paid out £10 more than its price less fees.
const ROWS = [
  ["Guest A 2", "03/11/2026", "05/11/2026", "200.00", "30.00", "170.00", "25.50", "5.10", "50.00", "0.00", "89.40"],
  ["Guest B 3", "10/11/2026", "13/11/2026", "300.00", "45.00", "255.00", "38.25", "7.65", "50.00", "0.00", "159.10"],
  ["Guest C 2", "27/11/2026", "29/11/2026", "150.00", "22.50", "137.50", "20.63", "4.13", "40.00", "0.00", "72.74"],
];
const head = (owner: string, total: string) => [
  "Example Stays Ltd",
  "hello@example.test",
  "A Owner",
  "METRICS",
  "Rental revenue: Property Manager Payout:",
  "Statement period: Issued date:",
  "£650.00 £84.38",
  "Expenses & extras: Owner Payout:",
  "01/11/2026 - 30/11/2026 02/12/2026",
  `£0.00 £${owner}`,
  "RENTAL ACTIVITY",
  "Guest",
  "Nights Listing",
  "Channel",
  "Check-in date",
  "Check-out Total price Payment fees Total payout Property Manager Payout Pm VAT Cleaning Fee Value Additional cleaning fee Owner Payout date",
  ...ROWS.flatMap(([g, i, o, ...m]) => [g!, "GARDEN ANNEX, SOMEWHERE", `Airbnb ${i}`, o!, ...m.map((x) => `£${x}`)]),
  "Totals",
  "7",
  "-",
  "-",
  "£650.00",
  "£97.50 £562.50",
  "£84.38 £16.88",
  "£140.00",
  "£0.00",
  `£${owner}`,
  "Note: Company Number: 0000",
  "Owner Payout: Statement total:",
  `£${owner} £${total}`,
];
const RAW = head("321.24", "321.24").join("\n");

// The same statement with each table row on one line.
const TABLE = [
  "Statement period: 01/11/2026 - 30/11/2026",
  "Issued date: 02/12/2026",
  "| Guest | Nights | Listing | Channel | Check-in | Check-out | Total price | Payment fees | Total payout | Property Manager Payout | Pm VAT | Cleaning Fee Value | Additional cleaning fee | Owner Payout |",
  ...ROWS.map(([g, i, o, ...m]) => `| ${g} | Garden Annex | Airbnb | ${i} | ${o} | ${m.map((x) => `£${x}`).join(" | ")} |`),
  "| Totals | 7 | - | - | - | - | £650.00 | £97.50 | £562.50 | £84.38 | £16.88 | £140.00 | £0.00 | £321.24 |",
  "Owner Payout: £321.24",
  "Statement total: £321.24",
].join("\n");

const ctx: TaxReadContext = readContext({
  today: "2026-12-03",
  streams: [
    { name: "Example Court", type: "property" },
    { name: "Garden Annex (Airbnb)", type: "property" },
    { name: "Consulting", type: "self-employed" },
  ],
  categories: {
    income: ["Rent", "Consultancy (self-employed)"],
    property: ["Management fees", "Booking platform fees", "Cleaning", "Other allowable expenses"],
    selfEmployed: ["Travel"],
  },
  examples: [
    { stream: "Garden Annex (Airbnb)", kind: "income", category: "Rent", description: "October bookings, gross rental revenue", source: "Example Stays revised statement, issued 6 Nov 2026" },
  ],
})!;

const amounts = (items: { kind: string; amount: number; check: boolean }[]) => items.map((i) => [i.kind, i.amount, i.check]);

describe("short-let owner statements", () => {
  it("files the month's totals, one line per column, and holds the unexplained gap", () => {
    const r = readOwnerStatement(RAW, ctx, "statement.pdf")!;
    expect(amounts(r.items)).toEqual([
      ["income", 650, false],
      ["income", 10, true],
      ["expense", 97.5, false],
      ["expense", 101.26, false],
      ["expense", 140, false],
    ]);
    expect(r.items.every((i) => i.date === "2026-11-30" && i.stream === "Garden Annex (Airbnb)")).toBe(true);
    expect(r.items.map((i) => i.category)).toEqual(["Rent", "Rent", "Booking platform fees", "Management fees", "Cleaning"]);
    expect(r.items[0]!.description).toBe("November 2026 bookings, gross rental revenue (3 stays, 7 nights)");
    expect(r.items[3]!.description).toBe("Property manager fee £84.38 plus VAT £16.88, November 2026");
    expect(r.items[0]!.source).toBe("Example Stays statement, issued 2 Dec 2026");
    expect(r.items[1]!.why).toContain("£10.00");
    expect(r.note).toBe("Read as a short-let owner statement for November 2026 (owner payout £321.24): 4 lines filed, 1 held to check.");
  });

  it("reads the same figures when each row is on one line", () => {
    const r = readOwnerStatement(TABLE, ctx, "statement.pdf")!;
    expect(amounts(r.items)).toEqual(amounts(readOwnerStatement(RAW, ctx, "statement.pdf")!.items));
  });

  it("files nothing when the totals don't add up to the owner payout", () => {
    const r = readOwnerStatement(head("330.00", "330.00").join("\n"), ctx, "statement.pdf")!;
    expect(r.items).toEqual([]);
    expect(r.note).toContain("nothing was filed");
  });

  it("holds an amount the statement takes off without itemising it", () => {
    const r = readOwnerStatement(head("321.24", "301.24").join("\n"), ctx, "statement.pdf")!;
    expect(r.items.at(-1)).toMatchObject({ kind: "expense", amount: 20, check: true });
  });

  it("holds every line when no stream is named in it", () => {
    const other = { ...ctx, streams: [{ name: "Hill House", type: "property" as const }, ...ctx.streams.filter((s) => s.type !== "property")] };
    const r = readOwnerStatement(RAW, other, "statement.pdf")!;
    expect(r.items.every((i) => i.check && i.why?.includes("which property"))).toBe(true);
    expect(r.items[0]!.source).toBe("statement.pdf, issued 2 Dec 2026");
  });

  it("leaves other documents to the model", () => {
    expect(isOwnerStatement("Rent received 1,200.00\nManagement fee 120.00\nPayment to landlord 1,080.00")).toBe(false);
    expect(readOwnerStatement("Tesco receipt total 12.50", ctx, "r.pdf")).toBeNull();
  });

  it("is read without the model when dropped as a PDF", async () => {
    let calls = 0;
    const ai = {
      toMarkdown: async () => ({ format: "markdown", data: RAW }),
      run: async () => {
        calls++;
        return { response: { items: [] } };
      },
    } as unknown as Ai;
    const r = await readTaxInput(ai, { kind: "pdf", file: new Blob(["x"]), name: "statement.pdf" }, ctx);
    expect(calls).toBe(0);
    expect(r.items).toHaveLength(5);
  });
});
