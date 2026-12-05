import { afterEach, describe, expect, it, vi } from "vitest";
import { localPriceToGbp, type FxRates } from "@investment-tracker/shared";
import {
  buildPriceBook,
  mergePriceMarks,
  resetClientQuoteCache,
  unpricedLines,
} from "@/features/markets/lib/prices";
import type { HoldingOverridesFile } from "@/features/markets/lib/holdingOverrides";
import {
  mergeOwnerIntoSnapshot,
  type PortfolioSnapshot,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";

const fx: FxRates = { usdGbp: 0.75, eurGbp: 0.85 };
const gbpMeta = { ticker: "LLOY.L", ccy: "GBp" as const, scale: 0.01 };

describe("localPriceToGbp with the feed's quote currency", () => {
  it("keeps a sub-£1 London share in pence when Yahoo says GBp", () => {
    expect(localPriceToGbp(75.5, gbpMeta, fx, "GBp")).toBeCloseTo(0.755, 6);
    expect(localPriceToGbp(75.5, gbpMeta, fx, "GBX")).toBeCloseTo(0.755, 6);
  });

  it("does not divide by 100 when Yahoo says the London quote is in pounds", () => {
    expect(localPriceToGbp(101.5, gbpMeta, fx, "GBP")).toBeCloseTo(101.5, 6);
    expect(localPriceToGbp(9.5, gbpMeta, fx, "GBP")).toBeCloseTo(9.5, 6);
  });

  it("converts foreign quotes into £ (GBP per unit of foreign currency)", () => {
    expect(localPriceToGbp(200, gbpMeta, fx, "USD")).toBeCloseTo(150, 6);
    expect(localPriceToGbp(100, gbpMeta, fx, "EUR")).toBeCloseTo(85, 6);
  });

  it("falls back to the ticker map when the feed gives no currency", () => {
    expect(localPriceToGbp(500, gbpMeta, fx)).toBeCloseTo(5, 6);
    expect(localPriceToGbp(500, gbpMeta, fx, null)).toBeCloseTo(5, 6);
    expect(
      localPriceToGbp(200, { ticker: "TSLA", ccy: "USD", scale: 1 }, fx),
    ).toBeCloseTo(150, 6);
  });
});

function holding(stock: string, heldQty: number, heldCost: number): TaggedHolding {
  return {
    owner: "Alex",
    account: "ISA",
    stock,
    buysQty: heldQty,
    sellsQty: 0,
    otherInQty: 0,
    otherOutQty: 0,
    totalCostIn: heldCost,
    totalProceeds: 0,
    corpCashIn: 0,
    corpCashOut: 0,
    realizedPnl: 0,
    heldQty,
    heldCost,
    tradeCount: 1,
    openLots: [],
    warnings: [],
    eventsLog: [],
  };
}

function yahooBody(symbol: string, price: number, currency: string) {
  return {
    chart: { result: [{ meta: { regularMarketPrice: price, currency, symbol } }] },
  };
}

describe("buildPriceBook", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetClientQuoteCache();
  });

  it("values a 75.5p share at £0.755 per share, not £75.50", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = String(input);
        let body: unknown;
        if (url.includes("USDGBP")) body = yahooBody("USDGBP=X", 0.75, "GBP");
        else if (url.includes("EURGBP")) body = yahooBody("EURGBP=X", 0.85, "GBP");
        else if (url.includes("LLOY.L")) body = yahooBody("LLOY.L", 75.5, "GBp");
        else return new Response("not found", { status: 404 });
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    const overrides: HoldingOverridesFile = {
      version: 1,
      updatedAt: "2026-09-01T00:00:00.000Z",
      overrides: [
        {
          key: "Alex|ISA|Lloyds Banking Group plc",
          owner: "Alex",
          account: "ISA",
          stock: "Lloyds Banking Group plc",
          yahooTicker: "LLOY.L",
          updatedAt: "2026-09-01T00:00:00.000Z",
        },
      ],
    };
    const book = await buildPriceBook(
      [holding("Lloyds Banking Group plc", 1000, 600)],
      overrides,
    );
    expect(book.errors).toEqual([]);
    expect(book.gbpPerShare["Alex|ISA|Lloyds Banking Group plc"]).toBeCloseTo(0.755, 6);
    expect(book.marketValues["Alex|ISA|Lloyds Banking Group plc"]).toBeCloseTo(755, 4);
  });
});

describe("price marks survive a partial fetch", () => {
  const alexTsla = holding("Tesla Inc", 10, 2000);
  const samTsla = { ...holding("Tesla Inc", 4, 900), owner: "Sam" as const };
  const closed = holding("Apple Inc", 0, 0);

  it("keeps a missed line's last £/share at today's quantity", () => {
    const marks = mergePriceMarks(
      [alexTsla, { ...samTsla, heldQty: 5 }, closed],
      {
        marketValues: { "Sam|ISA|Tesla Inc": 1200, "Alex|ISA|Apple Inc": 50 },
        gbpPerShare: { "Sam|ISA|Tesla Inc": 300 },
      },
      {
        marketValues: { "Alex|ISA|Tesla Inc": 3100 },
        gbpPerShare: { "Alex|ISA|Tesla Inc": 310 },
      },
    );
    expect(marks.marketValues["Alex|ISA|Tesla Inc"]).toBe(3100);
    expect(marks.marketValues["Sam|ISA|Tesla Inc"]).toBe(1500);
    // Closed lines lose their mark.
    expect(marks.marketValues["Alex|ISA|Apple Inc"]).toBeUndefined();
  });

  it("does not price a closed line back into the book via a quantity adjustment", () => {
    const closed = holding("Unilever plc", 0, 0);
    const key = "Alex|ISA|Unilever plc";
    const overrides: HoldingOverridesFile = {
      version: 1,
      updatedAt: "2026-11-30T00:00:00.000Z",
      overrides: [
        {
          key,
          owner: "Alex",
          account: "ISA",
          stock: "Unilever plc",
          heldQty: 57,
          heldCost: 388,
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    };
    const marks = mergePriceMarks(
      [closed],
      { marketValues: { [key]: 2844 }, gbpPerShare: { [key]: 49.89 } },
      { marketValues: {}, gbpPerShare: {} },
      overrides,
    );
    expect(marks.marketValues[key]).toBeUndefined();
    expect(marks.gbpPerShare[key]).toBeUndefined();
  });

  it("lists open lines with a known ticker but no value", () => {
    const keys = unpricedLines(
      [alexTsla, samTsla, holding("Unknown Widget Co", 3, 30)],
      { "Alex|ISA|Tesla Inc": 3100 },
    );
    expect(keys).toEqual(["Sam|ISA|Tesla Inc"]);
  });
});

describe("an owner import keeps that owner's prices", () => {
  it("carries £/share to still-held lines at the new quantity", () => {
    const sam = (stock: string, qty: number) => ({ ...holding(stock, qty, 100), owner: "Sam" as const });
    const before = {
      version: 2,
      importedAt: "2026-11-27T00:00:00Z",
      sources: [],
      holdings: [holding("Tesla Inc", 10, 2000), sam("Tesla Inc", 4, ), sam("Cisco Systems Inc", 17)],
      summary: { totalRealizedPnl: 0, totalHeldCost: 0, openPositions: 3, lines: 3 },
      transactionCount: 3,
      openCount: 3,
      marketValues: { "Alex|ISA|Tesla Inc": 3000, "Sam|ISA|Tesla Inc": 1200, "Sam|ISA|Cisco Systems Inc": 900 },
      gbpPerShare: { "Alex|ISA|Tesla Inc": 300, "Sam|ISA|Tesla Inc": 300, "Sam|ISA|Cisco Systems Inc": 53 },
    } as unknown as PortfolioSnapshot;
    const { owner: _o, ...tsla } = sam("Tesla Inc", 5);
    const { owner: _c, ...cisco } = sam("Cisco Systems Inc", 0);
    const { owner: _n, ...intel } = sam("Intel Corporation", 31);
    const after = mergeOwnerIntoSnapshot(before, "Sam", [tsla, cisco, intel], {
      sourceFileName: "p.xlsx",
      fileHash: "h",
      importedAt: "2026-11-28T07:42:00Z",
      transactionCount: 3,
      openCount: 2,
      summary: before.summary,
    } as never);
    expect(after.marketValues?.["Alex|ISA|Tesla Inc"]).toBe(3000);
    expect(after.marketValues?.["Sam|ISA|Tesla Inc"]).toBe(1500);
    expect(after.marketValues?.["Sam|ISA|Cisco Systems Inc"]).toBeUndefined();
    expect(after.marketValues?.["Sam|ISA|Intel Corporation"]).toBeUndefined();
  });
});
