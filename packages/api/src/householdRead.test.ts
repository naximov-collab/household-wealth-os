import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import {
  HOUSEHOLD_SQL,
  SERVER_STATE_SQL,
  decryptHouseholdEnvelope,
  holdingsTable,
  latestValuations,
  normaliseKeyHex,
  readSectionPage,
  redact,
  rowsFromWranglerJson,
  sectionsOverview,
} from "../../../scripts/lib/household-read.mjs";

const KEY = "ab".repeat(32);

async function envelope(file: object, v: 1 | 2, gzip: boolean) {
  const key = await crypto.subtle.importKey("raw", Buffer.from(KEY, "hex"), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = Buffer.from(JSON.stringify(file));
  const body = gzip ? gzipSync(plain) : plain;
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, body);
  return {
    v,
    updatedAt: "2026-11-19T10:00:00Z",
    lastClientId: "phone",
    iv: Buffer.from(iv).toString("base64"),
    ciphertext: Buffer.from(ct).toString("base64"),
  };
}

const snapshot = {
  pricesAsOf: "2026-11-19T09:00:00Z",
  holdings: [
    { owner: "Alex", account: "SIPP", stock: "Wolters Kluwer CVA", heldQty: 20, heldCost: 2237 },
    { owner: "Sam", account: "ISA", stock: "Ocado Group plc", heldQty: 900, heldCost: 3101 },
    { owner: "Alex", account: "ISA", stock: "Sold Co", heldQty: 0, heldCost: 0 },
  ],
  marketValues: { "Sam|ISA|Ocado Group plc": 2853 },
};
const file = {
  updatedAt: "2026-11-19T10:00:00Z",
  lastClientId: "phone",
  bags: {
    "hl-portfolio-snapshot-v2": JSON.stringify(snapshot),
    "wealth-os-holding-overrides-v1": JSON.stringify({
      overrides: [{ key: "Alex|SIPP|Wolters Kluwer CVA", yahooTicker: "WKL.AS" }],
    }),
    "wealth-os-valuation-snapshots-v1": JSON.stringify({
      updatedAt: "2026-11-19",
      snapshots: [
        { id: "crypto:2026-10", domain: "crypto", month: "2026-10", valueGbp: 2500 },
        { id: "crypto:2026-11", domain: "crypto", month: "2026-11", valueGbp: 3000 },
      ],
    }),
    "wealth-os-banking-v1": JSON.stringify({ note: "Pay 20-00-00 12345678, card 4111 1111 1111 1111, alex@example.com" }),
  },
};

describe("household-read", () => {
  it("opens all three envelope forms the website has written", async () => {
    for (const [v, gz] of [[2, true], [1, false], [1, true]] as const) {
      const out = await decryptHouseholdEnvelope(KEY, await envelope(file, v, gz));
      expect(Object.keys(out.bags)).toHaveLength(4);
    }
  });

  it("rejects a wrong or malformed key without detail", async () => {
    await expect(decryptHouseholdEnvelope("cd".repeat(32), await envelope(file, 2, true))).rejects.toThrow(
      "does not open",
    );
    expect(() => normaliseKeyHex("abc")).toThrow("64 hex");
    expect(normaliseKeyHex(` ${KEY}\r\n`)).toBe(KEY);
  });

  it("lists open holdings with stored values and flags lines without a price", () => {
    const h = holdingsTable(file);
    expect(h.openLines).toBe(2);
    expect(h.totalValueGbp).toBe(2853);
    expect(h.totalCostGbp).toBe(5338);
    expect(h.linesWithoutValue).toEqual(["Wolters Kluwer CVA"]);
    expect(h.rows[0]).toMatchObject({ ticker: "WKL.AS", quantity: 20, valueGbp: null });
  });

  it("keeps the latest month per area and summarises sections", () => {
    expect(latestValuations(file)).toEqual({ crypto: { month: "2026-11", valueGbp: 3000 } });
    const s = sectionsOverview(file).find((x) => x.section === "wealth-os-valuation-snapshots-v1");
    expect(s?.items).toEqual({ snapshots: 2 });
  });

  it("masks bank identifiers and emails, but not share identifiers", () => {
    const page = readSectionPage(file, "wealth-os-banking-v1");
    expect(page.text).not.toMatch(/12345678|4111|example\.com|20-00-00/);
    expect(redact("ISIN US0378331005 · GB29NWBK60161331926819")).toBe("ISIN US0378331005 · [iban]");
    expect(readSectionPage(file, "nope").error).toMatch(/No section/);
  });

  it("pages long sections", () => {
    const p1 = readSectionPage(file, "hl-portfolio-snapshot-v2", 0, 100);
    expect(p1.nextOffset).toBe(100);
    const p2 = readSectionPage(file, "hl-portfolio-snapshot-v2", p1.nextOffset ?? 0, 100);
    expect(p2.offset).toBe(100);
  });

  it("runs only fixed SELECT statements", () => {
    for (const sql of [HOUSEHOLD_SQL, ...SERVER_STATE_SQL]) expect(sql).toMatch(/^SELECT /);
    expect(rowsFromWranglerJson('noise\n[{"results":[{"a":1}]}]')).toEqual([{ a: 1 }]);
    expect(rowsFromWranglerJson("not json")).toBeNull();
  });
});
