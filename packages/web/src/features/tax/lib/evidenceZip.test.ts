import { describe, expect, it } from "vitest";
import { taxSoFar, type TaxEntry } from "@investment-tracker/core";
import { demoTaxTrackerBook } from "@/features/tax/lib/demoTaxTracker";
import { crc32, evidenceItems, safeName, zipStore, type EvidenceOriginal } from "@/features/tax/lib/evidenceZip";

const entry = (over: Partial<TaxEntry>): TaxEntry => ({
  id: Math.random().toString(36).slice(2),
  year: "2026-27",
  date: "2026-06-01",
  stream: "Garden Flat",
  kind: "expense",
  category: "Cleaning",
  description: "Clean",
  amount: 45,
  source: "Typed note",
  by: "ai",
  ...over,
});

const file = (name: string, type: string, text = name): EvidenceOriginal => ({ name, type, bytes: new TextEncoder().encode(text) });
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Reads back the names and contents from the zip's central directory. */
function unzip(zip: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const crc = v.getUint32(at + 16, true);
    const size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = text(zip.slice(at + 46, at + 46 + nameLen));
    const localName = v.getUint16(local + 26, true);
    const data = zip.slice(local + 30 + localName, local + 30 + localName + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    at += 46 + nameLen;
  }
  return out;
}

describe("evidence zip", () => {
  it("matches the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("files originals by stream, names receipts by what they were, and lists every line", () => {
    const entries = [
      entry({ fileId: "a", description: "Kettle", amount: 24.99 }),
      entry({ fileId: "b", date: "2026-05-01", kind: "income", category: "Rent", description: "May rent", amount: 1200 }),
      entry({ fileId: "b", date: "2026-05-01", category: "Management fees", description: "Letting fee", amount: 144 }),
      entry({ fileId: "c", stream: "Consulting", category: "Travel", description: "Train: London/Leeds" }),
      entry({ fileId: "gone", description: "Lost one" }),
      entry({ by: "import", description: "From the old tracker", amount: 10 }),
    ];
    const originals = new Map([
      ["a", file("IMG_0001.HEIC", "image/jpeg")],
      ["b", file("Acme statement May.pdf", "application/pdf")],
      ["c", file("ticket.png", "image/png")],
    ]);
    const files = unzip(zipStore(evidenceItems("2026-27", entries, originals)));
    expect([...files.keys()].sort()).toEqual([
      "Tax evidence 2026-27/Consulting/2026-06-01 Train London Leeds.png",
      "Tax evidence 2026-27/Entries.csv",
      "Tax evidence 2026-27/Garden Flat/2026-05-01 Acme statement May.pdf",
      "Tax evidence 2026-27/Garden Flat/2026-06-01 Kettle.jpg",
      "Tax evidence 2026-27/Totals.csv",
    ]);
    expect(text(files.get("Tax evidence 2026-27/Garden Flat/2026-06-01 Kettle.jpg")!)).toBe("IMG_0001.HEIC");

    const raw = files.get("Tax evidence 2026-27/Entries.csv")!;
    expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = text(raw);
    expect(csv.startsWith("Date,Stream")).toBe(true);
    expect(csv).toContain("2026-05-01,Garden Flat,expense,Management fees,Letting fee,144.00,Typed note,Garden Flat/2026-05-01 Acme statement May.pdf");
    expect(csv).toContain("Lost one,45.00,Typed note,original couldn't be loaded");
    expect(csv).toContain("brought over from the earlier tracker");

    const totals = text(files.get("Tax evidence 2026-27/Totals.csv")!);
    expect(totals).toContain("Garden Flat,income,Rent,1200.00,1");
    expect(totals).toContain("Garden Flat,expense,Cleaning,79.99,3");
  });

  it("keeps two receipts with the same name apart", () => {
    const entries = [entry({ fileId: "a", description: "Clean" }), entry({ fileId: "b", description: "Clean" })];
    const originals = new Map([
      ["a", file("1.jpg", "image/jpeg")],
      ["b", file("2.jpg", "image/jpeg")],
    ]);
    const names = [...unzip(zipStore(evidenceItems("2026-27", entries, originals))).keys()];
    expect(names).toContain("Tax evidence 2026-27/Garden Flat/2026-06-01 Clean.jpg");
    expect(names).toContain("Tax evidence 2026-27/Garden Flat/2026-06-01 Clean (2).jpg");
  });

  it("names a camera-named photo of several lines after the supplier", () => {
    const entries = [
      entry({ fileId: "a", source: "Hardware Hut receipt", description: "Smoke alarm" }),
      entry({ fileId: "a", source: "Hardware Hut receipt", description: "Batteries" }),
    ];
    const names = [...unzip(zipStore(evidenceItems("2026-27", entries, new Map([["a", file("IMG_4821.jpg", "image/jpeg")]])))).keys()];
    expect(names).toContain("Tax evidence 2026-27/Garden Flat/2026-06-01 Hardware Hut receipt.jpg");
  });

  it("adds the full record: waiting lines with their files, settings, figures and a guide", () => {
    const { settings } = demoTaxTrackerBook();
    const entries = [entry({ fileId: "a", description: "Kettle" })];
    const waiting = [entry({ fileId: "w", description: "Unsure line", check: "the reader was unsure" })];
    const originals = new Map([
      ["a", file("a.jpg", "image/jpeg")],
      ["w", file("w.pdf", "application/pdf")],
    ]);
    const figures = taxSoFar(entries, settings, "2026-27");
    const files = unzip(
      zipStore(evidenceItems("2026-27", entries, originals, { exportedAt: "2026-12-03T12:00:00Z", waiting, settings, figures })),
    );
    const root = "Tax evidence 2026-27";
    expect(files.has(`${root}/How to verify (for an AI model).md`)).toBe(true);
    expect(files.has(`${root}/Garden Flat/2026-06-01 Unsure line.pdf`)).toBe(true);
    expect(text(files.get(`${root}/Waiting for a check.csv`)!)).toContain("the reader was unsure");
    const json = JSON.parse(text(files.get(`${root}/Tax record.json`)!));
    expect(json.entries[0]).toMatchObject({ description: "Kettle", evidenceFile: "Garden Flat/2026-06-01 Kettle.jpg" });
    expect(json.waitingForCheck[0]).toMatchObject({ check: "the reader was unsure", evidenceFile: "Garden Flat/2026-06-01 Unsure line.pdf" });
    expect(json.settings.year.id).toBe("2026-27");
    expect(json.settings.years).toBeUndefined();
    expect(json.figures.total).toBe(figures.total);
    expect(json.files).toHaveLength(2);
    // Without a record, the accountant's pack stays as it was.
    expect([...unzip(zipStore(evidenceItems("2026-27", entries, originals))).keys()]).toHaveLength(3);
  });

  it("makes names safe for any computer", () => {
    expect(safeName('a/b\\c:d*e?"f<g>h|i')).toBe("a b c d e f g h i");
    expect(safeName("ends with dots...")).toBe("ends with dots");
    expect(safeName("")).toBe("file");
  });
});
