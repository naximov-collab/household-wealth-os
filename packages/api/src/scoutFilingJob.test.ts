import { describe, expect, it } from "vitest";
import {
  carryFilingSignals,
  makeThrottle,
  pruneFilingCache,
  symbolForFiling,
} from "../../../scripts/lib/scout-filing-job.mjs";
import { parseForm4Xml } from "../../../scripts/lib/sec-filings.mjs";

const TSM_CIK = "0001046179";
const ACME_CIK = "0000123456";

const tickers = new Map([
  ["TSM", TSM_CIK],
  ["ACME", ACME_CIK],
  ["GOOGL", "0001652044"],
  ["GOOG", "0001652044"],
]);
const cikToSymbol = new Map([
  [TSM_CIK, "TSM"],
  [ACME_CIK, "ACME"],
  ["0001652044", "GOOGL"],
]);
const us = new Set(["TSM", "ACME", "GOOGL", "GOOG"]);

describe("symbolForFiling", () => {
  it("credits a buy to the ticker whose CIK filed it", () => {
    expect(symbolForFiling({ symbol: "ACME", issuerCik: ACME_CIK }, tickers, cikToSymbol, us)).toBe(
      "ACME",
    );
  });

  it("ignores a free-text symbol that belongs to another company", () => {
    expect(symbolForFiling({ symbol: "TSM", issuerCik: "0000999999" }, tickers, cikToSymbol, us)).toBe(
      null,
    );
  });

  it("uses the issuer CIK when the stated symbol is wrong", () => {
    expect(symbolForFiling({ symbol: "ACMEX", issuerCik: ACME_CIK }, tickers, cikToSymbol, us)).toBe(
      "ACME",
    );
  });

  it("keeps the stated share class when it matches the CIK", () => {
    expect(
      symbolForFiling({ symbol: "GOOG", issuerCik: "0001652044" }, tickers, cikToSymbol, us),
    ).toBe("GOOG");
  });

  it("drops filings with no issuer CIK", () => {
    expect(symbolForFiling({ symbol: "ACME" }, tickers, cikToSymbol, us)).toBe(null);
  });
});

describe("parseForm4Xml", () => {
  it("reads the issuer CIK beside the purchases", () => {
    const xml = `<ownershipDocument><issuer><issuerCik>123456</issuerCik>
      <issuerTradingSymbol>acme</issuerTradingSymbol></issuer>
      <reportingOwner><reportingOwnerId><rptOwnerName>Jane Roe</rptOwnerName></reportingOwnerId></reportingOwner>
      <nonDerivativeTable><nonDerivativeTransaction>
        <transactionDate><value>2026-11-20</value></transactionDate>
        <transactionCoding><transactionCode>P</transactionCode></transactionCoding>
      </nonDerivativeTransaction></nonDerivativeTable></ownershipDocument>`;
    expect(parseForm4Xml(xml)).toEqual({
      symbol: "ACME",
      issuerCik: ACME_CIK,
      owner: "Jane Roe",
      purchases: 1,
      dates: ["2026-11-20"],
    });
  });
});

describe("pruneFilingCache", () => {
  it("keeps only filings inside the window", () => {
    const kept = pruneFilingCache(
      {
        a: { fileDate: "2026-11-01", none: true },
        b: { fileDate: "2026-11-10", none: true },
        c: { fileDate: "junk" },
      },
      "2026-11-05",
    );
    expect(Object.keys(kept)).toEqual(["b"]);
  });
});

describe("makeThrottle", () => {
  it("spaces calls from parallel readers", async () => {
    const throttle = makeThrottle(50);
    const started = Date.now();
    await Promise.all([throttle(), throttle(), throttle(), throttle()]);
    // Four calls at 50/s: the last waits about 60 ms.
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });
});

describe("carryFilingSignals", () => {
  const seed = [{ symbol: "ACME" }, { symbol: "ZED" }];

  it("puts last night's insider buys back on fresh scores", () => {
    const out = carryFilingSignals(
      { asOf: "2026-11-26T22:30:00Z", items: { ACME: { rsi: 40, lastClose: 10 } } },
      {
        items: {
          ACME: { rsi: 38, form4FileDate: "2026-11-20", form4BuyerCount: 2, form4PurchaseCount: 3 },
        },
      },
      seed,
    );
    expect(out.items.ACME).toMatchObject({
      rsi: 40,
      form4FileDate: "2026-11-20",
      form4BuyerCount: 2,
      form4PurchaseCount: 3,
    });
  });

  it("drops buys older than the 21-day window", () => {
    const out = carryFilingSignals(
      { asOf: "2026-11-26T22:30:00Z", items: { ACME: { rsi: 40, lastClose: 10 } } },
      {
        items: {
          ACME: { form4FileDate: "2026-10-01", form4BuyerCount: 1, form4PurchaseCount: 1 },
        },
      },
      seed,
    );
    expect(out.items.ACME.form4FileDate).toBeUndefined();
  });

  it("works with no previous run", () => {
    const out = carryFilingSignals(
      { asOf: "2026-11-26T22:30:00Z", items: { ZED: { rsi: 55, lastClose: 3 } } },
      null,
      seed,
    );
    expect(out.items.ZED.rsi).toBe(55);
  });
});
