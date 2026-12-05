import { describe, expect, it } from "vitest";
import type { TaxEntry } from "@investment-tracker/core";
import { linesToEntries, readerContext, type ReadLine } from "@/features/tax/lib/taxReader";
import { openFile, sealFile, sha256Hex } from "@/features/tax/lib/taxFiles";
import { taxYearOfDate } from "@/features/tax/lib/taxYear";
import { demoTaxTrackerBook } from "@/features/tax/lib/demoTaxTracker";

const YEARS = ["2026-27", "2025-26"];

const line = (over: Partial<ReadLine> = {}): ReadLine => ({
  date: "2026-12-02",
  stream: "Holiday Let",
  kind: "expense",
  category: "Cleaning",
  description: "Guest clean",
  amount: 45,
  source: "Typed note",
  check: false,
  ...over,
});

describe("filing what the reader found", () => {
  it("files confident lines straight away and holds the rest", () => {
    const [ok, unsure] = linesToEntries([line(), line({ check: true, why: "the reader was unsure", amount: 12 })], [], "f1", YEARS);
    expect(ok).toMatchObject({ year: "2026-27", by: "ai", fileId: "f1" });
    expect(ok!.check).toBeUndefined();
    expect(unsure!.check).toBe("the reader was unsure");
  });

  it("flags a line that matches one already filed", () => {
    const existing = linesToEntries([line()], [], undefined, YEARS, "2026-12-01T00:00:00Z");
    const [again] = linesToEntries([line()], existing as TaxEntry[], undefined, YEARS);
    expect(again!.check).toMatch(/possible duplicate/);
    expect(again!.id).not.toBe(existing[0]!.id);
  });

  it("holds a line with no stream or category", () => {
    const [e] = linesToEntries([line({ stream: "" })], [], undefined, YEARS);
    expect(e!.check).toBeTruthy();
  });

  it("holds a line from a tax year the tracker doesn't cover", () => {
    const [old] = linesToEntries([line({ date: "2024-11-02" })], [], undefined, YEARS);
    expect(old).toMatchObject({ year: "2024-25" });
    expect(old!.check).toMatch(/2024-25 tax year/);
  });

  it("teaches the reader from past filings, one per supplier", () => {
    const { settings, entries } = demoTaxTrackerBook();
    const ctx = readerContext(settings, entries, "2026-12-03");
    expect(ctx.streams.map((s) => s.name)).toContain("Garden Flat");
    expect(ctx.examples.length).toBeLessThan(entries.length);
  });

  it("puts tax years on the 6 April line", () => {
    expect(taxYearOfDate("2026-04-05")).toBe("2025-26");
    expect(taxYearOfDate("2026-04-06")).toBe("2026-27");
  });
});

describe("stored originals", () => {
  it("encrypts and decrypts a file with its name and type", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const bytes = new TextEncoder().encode("receipt bytes");
    const sealed = await sealFile(key, bytes, { name: "r.jpg", type: "image/jpeg" });
    expect(new TextDecoder().decode(sealed)).not.toContain("receipt");
    const back = await openFile(key, sealed);
    expect(back).toMatchObject({ name: "r.jpg", type: "image/jpeg" });
    expect(new TextDecoder().decode(back.bytes)).toBe("receipt bytes");
    expect(await sha256Hex(bytes)).toMatch(/^[0-9a-f]{64}$/);
  });
});
