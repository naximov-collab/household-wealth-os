import { describe, expect, it } from "vitest";
import {
  checkItems,
  dedupeToPayout,
  dropBalanceLines,
  evidenceOf,
  headingOf,
  isoDate,
  payoutOf,
  readContext,
  readTaxInput,
  splitLines,
  streamNamed,
  systemPrompt,
  type TaxReadContext,
} from "./taxRead";
import { splitParts, isTaxFileId } from "./taxFiles";

const ctx: TaxReadContext = readContext({
  today: "2026-12-03",
  streams: [
    { name: "Garden Flat", type: "property" },
    { name: "Consulting", type: "self-employed" },
  ],
  categories: {
    income: ["Rent", "Consultancy (self-employed)"],
    property: ["Cleaning", "Management fees"],
    selfEmployed: ["Travel"],
  },
  examples: [{ stream: "Garden Flat", kind: "expense", category: "Management fees", description: "Letting fee", source: "Acme Lettings statement" }],
})!;

const line = (over: Record<string, unknown> = {}) => ({
  date: "2026-12-02",
  stream: "garden flat",
  kind: "expense",
  category: "cleaning",
  description: "End of tenancy clean",
  amount: 45,
  source: "Sparkle invoice 12",
  confidence: 0.92,
  ...over,
});

describe("tax reader checks", () => {
  it("keeps a confident line, with the household's own names", () => {
    const [item] = checkItems({ items: [line()] }, ctx);
    expect(item).toMatchObject({ stream: "Garden Flat", category: "Cleaning", amount: 45, check: false });
  });

  it("marks guesses for a person to confirm", () => {
    const items = checkItems(
      {
        items: [
          line({ stream: "Beach Hut" }),
          line({ category: "Travel" }),
          line({ confidence: 0.4 }),
          line({ date: "2027-05-01" }),
          line({ date: "sometime" }),
        ],
      },
      ctx,
    );
    expect(items.map((i) => i.check)).toEqual([true, true, true, true, true]);
    expect(items[0]!.why).toMatch(/stream/);
    expect(items[4]!.date).toBe("2026-12-03");
  });

  it("takes a shortened name when only one fits", () => {
    const [inc] = checkItems({ items: [line({ stream: "Consulting", kind: "income", category: "Consultancy" })] }, ctx);
    expect(inc).toMatchObject({ category: "Consultancy (self-employed)", check: false });
    const [vague] = checkItems({ items: [line({ category: "e" })] }, ctx);
    expect(vague!.check).toBe(true);
  });

  it("checks categories against the stream's type", () => {
    const [se] = checkItems({ items: [line({ stream: "Consulting", category: "travel" })] }, ctx);
    expect(se).toMatchObject({ category: "Travel", check: false });
  });

  it("drops junk: no amount, zero, absurd sizes, non-objects", () => {
    const items = checkItems({ items: [line({ amount: "x" }), line({ amount: 0 }), line({ amount: 5e6 }), "hello", line({ amount: "£1,250.50" })] }, ctx);
    expect(items.map((i) => i.amount)).toEqual([1250.5]);
  });

  it("reads UK day-first dates and rejects impossible ones", () => {
    expect(isoDate("21/11/2026")).toBe("2026-11-21");
    expect(isoDate("1.2.26")).toBe("2026-02-01");
    expect(isoDate("2026-11-21")).toBe("2026-11-21");
    expect(isoDate("31/02/2026")).toBe("");
    const [item] = checkItems({ items: [line({ date: "02/12/2026" })] }, ctx);
    expect(item).toMatchObject({ date: "2026-12-02", check: false });
  });

  it("turns a statement's minus-signed deductions into costs, but keeps a lone credit", () => {
    const flipped = checkItems({ items: [line({ kind: "income", category: "Rent", amount: 1375 }), line({ amount: -99 }), line({ amount: -36 })] }, ctx);
    expect(flipped.map((i) => i.amount)).toEqual([1375, 99, 36]);
    const mixed = checkItems({ items: [line({ amount: 40 }), line({ amount: -25 }), line({ amount: -15, description: "Refund of call-out charge" })] }, ctx);
    expect(mixed.map((i) => i.amount)).toEqual([40, 25, -15]);
    const credit = checkItems({ items: [line({ amount: -20 })] }, ctx);
    expect(credit[0]!.amount).toBe(-20);
  });

  it("reads a JSON string reply, even with words around it", () => {
    expect(checkItems(`Here you go: ${JSON.stringify({ items: [line()] })}`, ctx)).toHaveLength(1);
    expect(checkItems("no json here", ctx)).toEqual([]);
  });

  it("puts the streams, categories and past filings in the prompt", () => {
    const p = systemPrompt(ctx);
    expect(p).toContain("Garden Flat (let property)");
    expect(p).toContain("Acme Lettings statement");
    expect(p).toContain("Today is 2026-12-03");
  });

  it("refuses context without streams or a date", () => {
    expect(readContext({ today: "2026-12-03", streams: [] })).toBeNull();
    expect(readContext({ streams: [{ name: "x" }] })).toBeNull();
  });
});

describe("reading with the model", () => {
  it("sends a photo as an image and returns checked lines", async () => {
    let sent: unknown;
    const ai = {
      run: async (_m: string, body: unknown) => {
        sent = body;
        return { response: { items: [line()] } };
      },
    } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "image", dataUrl: "data:image/jpeg;base64,AAAA" }, ctx);
    expect(res.items).toHaveLength(1);
    expect(JSON.stringify(sent)).toContain("image_url");
  });

  it("asks for a photo when a PDF has no text", async () => {
    const ai = { toMarkdown: async () => ({ format: "markdown", data: "  " }), run: async () => ({}) } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "pdf", file: new Blob(["%PDF"]), name: "scan.pdf" }, ctx);
    expect(res.items).toEqual([]);
    expect(res.note).toMatch(/photo/);
  });
});

describe("long documents", () => {
  it("splits into parts of whole lines", () => {
    const text = Array.from({ length: 45 }, (_, i) => `line ${i}`).join("\n\n");
    const parts = splitLines(text, 20);
    expect(parts.map((p) => p.split("\n").length)).toEqual([20, 20, 5]);
    expect(splitLines("a".repeat(3000) + "\nb", 20, 2500)).toHaveLength(2);
  });

  it("repeats only the heading to later parts, never real rows", () => {
    expect(headingOf("Date,Description,Amount\n02/12/2026,Clean,-45\n03/12/2026,Keys,-8")).toBe("Date,Description,Amount");
    expect(headingOf("Acme Lettings\nGarden Flat\n2026-11-01 Rent 1200")).toBe("Acme Lettings\nGarden Flat");
    expect(headingOf("02/12/2026,Clean,-45")).toBe("");
  });

  it("reads the parts side by side, retries once, and says when some are missing", async () => {
    let calls = 0;
    let retried = false;
    const ai = {
      run: async (_m: string, body: { messages: { content: string }[] }) => {
        calls++;
        const user = body.messages[1]!.content;
        if (user.includes("part 2 of 3")) throw new Error("3046: Request timeout");
        if (user.includes("part 3 of 3") && !retried) {
          retried = true;
          throw new Error("3046: Request timeout");
        }
        return { response: { items: [line({ amount: -10 }), line({ amount: -20 })] } };
      },
    } as unknown as Ai;
    const text = Array.from({ length: 30 },(_, i) => `02/12/2026 cost ${i} -1.00`).join("\n");
    const res = await readTaxInput(ai, { kind: "text", text, name: "statement.csv" }, ctx);
    // Part 3 fails once and is retried; part 2 fails twice and is reported.
    expect(calls).toBe(5);
    expect(res.items.map((i) => i.amount)).toEqual([10, 20, 10, 20]);
    expect(res.note).toMatch(/1 of 3 sections.*Undo and drop it again/);
  });
});

/** A made-up agent statement laid out like the real ones: an opening balance, then the month. */
const STATEMENT = [
  "Example Lettings Ltd                     Date: 20/11/2026",
  "Landlord Statement to 20/11/2026",
  "Property: Garden Flat",
  "Date         Description                                   Net        VAT       Gross",
  "Income       Opening Balance                               £1,200.00  £0.00     £0.00",
  "20/11/2026   Rent from 20/11/2026 to 19/12/2026            £1,200.00  £0.00",
  "                                                                               £1,200.00",
  "Expenditure  Compliance Fee                      Subtotal  £25.00     £5.00     £1,200.00",
  "20/11/2026   Letting fees at 6%                            £60.00     £12.00    £30.00",
  "                                                 Subtotal  £85.00     £17.00    £72.00",
  "Landlord Payments                                          £1,098.00  £0.00     £102.00",
  "20/11/2026 Payment to Landlord                             £1,098.00  £0.00",
  "                                               Closing Balance  £1,098.00",
].join("\n");

describe("agent statements", () => {
  it("takes out balances and payouts before the model reads it", () => {
    const kept = dropBalanceLines(STATEMENT);
    expect(kept).not.toMatch(/Opening Balance|Payment to Landlord|Landlord Payments|Closing Balance/);
    expect(kept).toContain("Rent from 20/11/2026 to 19/12/2026");
    expect(kept).toContain("Letting fees at 6%");
  });

  it("finds the dates and figures a document shows", () => {
    const ev = evidenceOf(`${STATEMENT}\nPaid 3rd December 2026, due Jan 5, 2027`);
    expect([...ev.dates].sort()).toEqual(["2026-11-20", "2026-12-03", "2026-12-19", "2027-01-05"]);
    expect(ev.pence.has(120000)).toBe(true);
    expect(ev.pence.has(3000)).toBe(true);
    expect(ev.pence.has(4500)).toBe(false);
  });

  it("holds a line whose date or amount the document doesn't show", async () => {
    let sent = "";
    const ai = {
      toMarkdown: async () => ({ format: "markdown", data: STATEMENT }),
      run: async (_m: string, body: { messages: { content: string }[] }) => {
        sent = body.messages[1]!.content;
        return {
          response: {
            items: [
              // What the model did with a real statement's opening balance.
              line({ date: "2026-11-01", kind: "income", category: "Rent", description: "Rent 1 Nov to 30 Nov 2026", amount: 1200 }),
              line({ date: "2026-11-20", kind: "income", category: "Rent", description: "Rent from 20/11/2026 to 19/12/2026", amount: 1200 }),
              line({ date: "2026-11-20", category: "Management fees", description: "Compliance Fee", amount: 30 }),
              line({ date: "2026-11-20", category: "Management fees", description: "Letting fees", amount: 72 }),
              line({ date: "2026-11-20", category: "Management fees", description: "Worked-out fee", amount: 45 }),
            ],
          },
        };
      },
    } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "pdf", file: new Blob(["%PDF"]), name: "statement.pdf" }, ctx);
    expect(sent).not.toContain("Opening Balance");
    expect(res.items.map((i) => i.check)).toEqual([true, true, true, true, true]);
    expect(res.items[0]!.why).toMatch(/date isn't in the document/);
    expect(res.items[4]!.why).toMatch(/amount isn't in the document/);
    expect(res.items[1]!.why).toMatch(/come to £2253.00 but the statement paid out £1098.00/);
  });

  it("reads a statement again, told what's wrong, when it doesn't add up", async () => {
    const asked: string[] = [];
    const rent = line({ date: "2026-11-20", kind: "income", category: "Rent", description: "Rent", amount: 1200 });
    const ai = {
      toMarkdown: async () => ({ format: "markdown", data: STATEMENT }),
      run: async (_m: string, body: { messages: { content: string }[] }) => {
        const msgs = body.messages;
        asked.push(msgs[msgs.length - 1]!.content);
        // First reading splits the fees into net and VAT; the second uses gross.
        const fees =
          msgs.length > 2
            ? [line({ date: "2026-11-20", category: "Management fees", amount: 30 }), line({ date: "2026-11-20", category: "Management fees", amount: 72 })]
            : [25, 5, 60, 12, 72].map((a) => line({ date: "2026-11-20", category: "Management fees", amount: a }));
        return { response: { items: [rent, ...fees] } };
      },
    } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "pdf", file: new Blob(["%PDF"]), name: "statement.pdf" }, ctx);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatch(/come to £1026.00.*paid the landlord £1098.00/);
    expect(res.items.map((i) => [i.amount, i.check])).toEqual([
      [1200, false],
      [30, false],
      [72, false],
    ]);
  });

  it("leaves out a rent read twice (Net and Gross columns) when that makes it add up", async () => {
    let calls = 0;
    const ai = {
      toMarkdown: async () => ({ format: "markdown", data: STATEMENT }),
      run: async () => {
        calls++;
        return {
          response: {
            items: [
              line({ date: "2026-11-20", kind: "income", category: "Rent", description: "Rent 20 Nov to 19 Dec 2026", amount: 1200 }),
              line({ date: "2026-11-20", category: "Management fees", description: "Compliance Fee", amount: 30 }),
              line({ date: "2026-11-20", kind: "income", category: "Rent", description: "Rent from 20/11/2026 to 19/12/2026", amount: 1200 }),
              line({ date: "2026-11-20", category: "Management fees", description: "Letting fees", amount: 72 }),
            ],
          },
        };
      },
    } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "pdf", file: new Blob(["%PDF"]), name: "statement.pdf" }, ctx);
    expect(calls).toBe(1);
    expect(res.items.map((i) => [i.description, i.amount, i.check])).toEqual([
      ["Rent 20 Nov to 19 Dec 2026", 1200, false],
      ["Compliance Fee", 30, false],
      ["Letting fees", 72, false],
    ]);
    expect(res.note).toMatch(/Left out "Rent from 20\/11\/2026 to 19\/12\/2026" £1200.00: read twice/);
  });

  it("never drops a twin that doesn't make it add up", () => {
    const fee = { date: "2026-11-20", stream: "Garden Flat", kind: "expense" as const, category: "Cleaning", description: "Fee", amount: 20, source: "", check: false };
    const rent = { ...fee, kind: "income" as const, category: "Rent", description: "Rent", amount: 100 };
    // Two genuine £20 fees: 100 - 20 - 20 = 60 is the payout, so both stay.
    expect(dedupeToPayout([rent, fee, fee], 60)).toBeNull();
    expect(dedupeToPayout([rent, fee, fee], 80)!.kept).toHaveLength(2);
    expect(dedupeToPayout([rent, fee], 50)).toBeNull();
  });

  it("files a statement straight away when its lines add up to the payout", async () => {
    const ai = {
      toMarkdown: async () => ({ format: "markdown", data: STATEMENT }),
      run: async () => ({
        response: {
          items: [
            line({ date: "2026-11-20", kind: "income", category: "Rent", description: "Rent", amount: 1200 }),
            line({ date: "2026-11-20", category: "Management fees", description: "Compliance Fee", amount: 30 }),
            line({ date: "2026-11-20", category: "Management fees", description: "Letting fees", amount: 72 }),
          ],
        },
      }),
    } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "pdf", file: new Blob(["%PDF"]), name: "statement.pdf" }, ctx);
    expect(res.items.map((i) => i.check)).toEqual([false, false, false]);
    expect(payoutOf(STATEMENT)).toBe(1098);
    expect(payoutOf("no payout here")).toBeNull();
  });

  it("holds a line whose property the text doesn't name", async () => {
    expect(streamNamed("Property: 6 Garden-Flat", "Garden Flat", [])).toBe(true);
    // A supplier filed to that stream before counts as naming it.
    expect(streamNamed("Acme Lettings Ltd statement", "Garden Flat", ctx.examples)).toBe(true);
    expect(streamNamed("Acme Lettings Ltd statement", "Consulting", ctx.examples)).toBe(false);
    const ai = { run: async () => ({ response: { items: [line({ date: "2026-12-02", amount: 85 })] } }) } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "text", text: "paid the plumber 85 quid yesterday" }, ctx);
    expect(res.items[0]).toMatchObject({ stream: "Garden Flat", check: true });
    expect(res.items[0]!.why).toMatch(/nothing in it says it's for Garden Flat/);
  });

  it("leaves a typed note's dates and figures alone", async () => {
    const ai = { run: async () => ({ response: { items: [line({ date: "2026-12-02", amount: 45 })] } }) } as unknown as Ai;
    const res = await readTaxInput(ai, { kind: "text", text: "Garden flat clean 45 yesterday" }, ctx);
    expect(res.items[0]!.check).toBe(false);
  });
});

describe("stored originals", () => {
  it("splits and joins parts exactly", () => {
    const parts = splitParts("abcdefghij", 4);
    expect(parts).toEqual(["abcd", "efgh", "ij"]);
    expect(parts.join("")).toBe("abcdefghij");
    expect(isTaxFileId("a".repeat(64))).toBe(true);
    expect(isTaxFileId("../etc")).toBe(false);
  });
});
