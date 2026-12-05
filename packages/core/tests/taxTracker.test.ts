import { describe, expect, it } from "vitest";
import { BANDS_2026_27, class4, incomeTax, taxSoFar, type TaxEntry } from "../src/taxTracker";
import { readTrackerExport } from "../src/taxTrackerImport";

/** The earlier tracker page's maths, copied as the reference the port must match. */
function original(entries: Array<Omit<TaxEntry, "id" | "by">>, salary: number, interest: number, poa: number, bf: { alex: number; sam: number }) {
  const T = { pa: 12570, basicBand: 37700, addStart: 125140, taperStart: 100000, propAllowance: 1000, c4Lower: 12570, c4Upper: 50270 };
  const it = (ns: number, ani: number) => {
    const pa = ani > T.taperStart ? Math.max(0, T.pa - (ani - T.taperStart) / 2) : T.pa;
    const taxable = Math.max(0, ns - pa);
    const basic = Math.min(taxable, T.basicBand);
    const higher = Math.min(Math.max(0, taxable - T.basicBand), T.addStart - T.basicBand);
    return basic * 0.2 + higher * 0.4 + Math.max(0, taxable - T.addStart) * 0.45;
  };
  const c4 = (p: number) => 0.06 * Math.max(0, Math.min(p, T.c4Upper) - T.c4Lower) + 0.02 * Math.max(0, p - T.c4Upper);
  const opts = (inc: number, exp: number, fin: number) => [
    { profit: Math.max(0, inc - exp), credit: 0.2 * Math.min(fin, Math.max(0, inc - exp)) },
    { profit: Math.max(0, inc - T.propAllowance), credit: 0 },
  ];
  const half = (f: (e: (typeof entries)[number]) => boolean) => entries.filter(f).reduce((a, e) => a + e.amount, 0) / 2;
  const isProp = (e: (typeof entries)[number]) => e.stream !== "Consulting";
  const propInc = half((e) => isProp(e) && e.kind === "income");
  const propExp = half((e) => isProp(e) && e.kind === "expense" && e.category !== "Mortgage interest");
  const propFin = half((e) => isProp(e) && e.kind === "expense" && e.category === "Mortgage interest");
  const se = entries.filter((e) => e.stream === "Consulting").reduce((a, e) => a + (e.kind === "income" ? e.amount : -e.amount), 0);
  const base = it(salary, salary + interest);
  const alex = Math.max(0, opts(propInc, propExp, propFin + bf.alex).map((o) => it(salary + o.profit, salary + interest + o.profit) - base - o.credit).sort((a, b) => a - b)[0]!);
  const sam = opts(propInc, propExp, propFin + bf.sam).map((o) => Math.max(0, it(se + o.profit, se + o.profit) - o.credit) + c4(se)).sort((a, b) => a - b)[0]!;
  return { alex, sam, still: Math.max(0, sam - poa) };
}

const e = (stream: string, kind: "income" | "expense", category: string, amount: number, date = "2026-06-01") => ({
  year: "2026-27",
  date,
  stream,
  kind,
  category,
  description: `${category} ${amount}`,
  amount,
  source: "test",
});

function exportFile(entries: ReturnType<typeof e>[], salary = 94000, interest = 500, poa = 8000) {
  return {
    constants: {
      TAX: { pa: 12570, basicBand: 37700, addStart: 125140, taperStart: 100000, propAllowance: 1000, c4Lower: 12570, c4Upper: 50270 },
      ALEX_SALARY: salary,
      ALEX_INTEREST: interest,
      SAM_POA: poa,
      FINANCE_BF: { alex: 60, sam: 70 },
      FINANCE_CATEGORY: "Mortgage interest",
      PROPERTY_STREAMS: ["Flat A", "Cottage"],
      STREAMS: ["Consulting", "Flat A", "Cottage"],
      YEARS: [{ value: "2026-27", label: "2026-27" }, { value: "2025-26", label: "2025-26" }],
      WHERE: { "Flat A": "SA105" },
    },
    stillNeeded: [{ text: "Mortgage statements", done: false }],
    entries,
  };
}

const scenarios: Record<string, ReturnType<typeof e>[]> = {
  "rent with small costs (allowance wins)": [e("Flat A", "income", "Rent", 9000), e("Flat A", "expense", "Cleaning", 300), e("Consulting", "income", "Consultancy (self-employed)", 46000)],
  "rent with big costs and mortgage interest (actual wins)": [
    e("Flat A", "income", "Rent", 15000),
    e("Flat A", "expense", "Management fees", 4000),
    e("Flat A", "expense", "Mortgage interest", 6000),
    e("Cottage", "income", "Rent", 1041.35),
    e("Cottage", "expense", "Cleaning", 1200.17),
    e("Cottage", "expense", "Management fees", -174.94),
    e("Consulting", "income", "Consultancy (self-employed)", 80000),
    e("Consulting", "expense", "Travel", 2000),
  ],
  "nothing yet": [],
};

describe("tax tracker maths", () => {
  for (const [name, entries] of Object.entries(scenarios)) {
    it(`matches the earlier tracker: ${name}`, () => {
      const imp = readTrackerExport(exportFile(entries))!;
      const got = taxSoFar(imp.entries, imp.settings, "2026-27");
      const want = original(entries, 94000, 500, 8000, { alex: 60, sam: 70 });
      expect(got.people[0]!.total).toBeCloseTo(want.alex, 9);
      expect(got.people[1]!.total).toBeCloseTo(want.sam, 9);
      expect(got.people[1]!.stillToCover).toBeCloseTo(want.still, 9);
    });
  }

  it("tapers the allowance above £100k and taxes the band edges", () => {
    expect(incomeTax(100000, 100000, BANDS_2026_27)).toBeCloseTo(27432, 6);
    // £110k: allowance 7,570, so 102,430 taxable.
    expect(incomeTax(110000, 110000, BANDS_2026_27)).toBeCloseTo(37700 * 0.2 + (102430 - 37700) * 0.4, 6);
    expect(class4(50270, BANDS_2026_27)).toBeCloseTo(0.06 * 37700, 6);
    expect(class4(60270, BANDS_2026_27)).toBeCloseTo(0.06 * 37700 + 200, 6);
  });

  it("leaves out lines still waiting for a check", () => {
    const imp = readTrackerExport(exportFile([e("Flat A", "income", "Rent", 20000)]))!;
    const waiting = { ...imp.entries[0]!, id: "w", check: "the reader was unsure" };
    const got = taxSoFar([...imp.entries, waiting], imp.settings, "2026-27");
    expect(got.streams[1]!.income).toBe(20000);
    expect(got.entries).toBe(1);
  });

  it("splits a property by owner shares", () => {
    const imp = readTrackerExport(exportFile([e("Flat A", "income", "Rent", 20000)]))!;
    imp.settings.streams[1]!.owners = { alex: 1 };
    const got = taxSoFar(imp.entries, imp.settings, "2026-27");
    expect(got.people[0]!.propertyIncome).toBe(20000);
    expect(got.people[1]!.propertyIncome).toBe(0);
  });
});

describe("tracker import", () => {
  it("maps settings and entries, and gives the same ids twice", () => {
    const file = exportFile(scenarios["rent with small costs (allowance wins)"]!);
    const a = readTrackerExport(file)!;
    const b = readTrackerExport(JSON.parse(JSON.stringify(file)))!;
    expect(a.entries.map((x) => x.id)).toEqual(b.entries.map((x) => x.id));
    expect(a.settings.streams.map((s) => [s.name, s.type])).toEqual([
      ["Consulting", "self-employed"],
      ["Flat A", "property"],
      ["Cottage", "property"],
    ]);
    expect(a.settings.years[0]!.people[1]!.paymentsOnAccount).toBe(8000);
    expect(a.settings.years[1]!.people[1]!.paymentsOnAccount).toBe(0);
    expect(a.settings.stillNeeded[0]!.text).toBe("Mortgage statements");
    expect(a.entries.every((x) => x.by === "import")).toBe(true);
  });

  it("keeps two identical lines apart and skips junk", () => {
    const line = e("Flat A", "income", "Rent", 1250);
    const imp = readTrackerExport(exportFile([line, line, { ...line, amount: "x" as unknown as number }]))!;
    expect(new Set(imp.entries.map((x) => x.id)).size).toBe(2);
    expect(imp.skipped).toBe(1);
    expect(readTrackerExport({ entries: [] })).toBeNull();
  });
});
