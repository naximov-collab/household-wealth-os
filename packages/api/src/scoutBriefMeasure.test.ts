import { describe, expect, it } from "vitest";
import { expandScoutBrief } from "./universe";
import {
  annualSeries,
  annualsAsOf,
  annualsFromCompanyFacts,
  buildMeasure,
  compactBrief,
  dividendsFromYahooResult,
  rebuyTrade,
  resolveBookSymbol,
  scaleChartToMajor,
  sqlUpdateBrief,
  tickerByStockFromSource,
} from "../../../scripts/lib/scout-brief-measure.mjs";
import { readFileSync } from "node:fs";

function monthBars(count: number, close = 100) {
  const bars = [];
  let year = 2018;
  let month = 1;
  for (let i = 0; i < count; i++) {
    const day = `${year}-${String(month).padStart(2, "0")}-28`;
    bars.push([day, close, close, close, close, 1]);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return bars;
}

describe("scout brief measure", () => {
  it("reads dividend stamps and scales London pence into pounds", () => {
    const result = {
      meta: { currency: "GBp", gmtoffset: 0 },
      events: {
        dividends: {
          "1609459200": { amount: 50, date: 1609459200 },
        },
      },
    };
    const raw = dividendsFromYahooResult(result);
    expect(raw[0]?.amount).toBe(50);
    const scaled = scaleChartToMajor(result, {
      bars: [["2021-01-01", 4600, 4600, 4600, 4600, 1]],
      dividends: raw,
    });
    expect(scaled.bars[0][4]).toBe(46);
    expect(scaled.dividends[0].amount).toBe(0.5);
  });

  it("keeps the current month out of the yield history", () => {
    const bars = monthBars(40);
    const dividends = bars.map((bar) => ({
      date: String(bar[0]).slice(0, 8) + "15",
      amount: 0.25,
    }));
    const measured = buildMeasure({ bars, dividends, annuals: null });
    expect(measured.yieldHistory.length).toBe(39);
    expect(measured.trailingYield).toBeGreaterThan(0.02);
    expect(measured.dividendYears.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps one annual filing and drops a quarter", () => {
    const rows = annualSeries(
      {
        Revenues: {
          units: {
            USD: [
              { fp: "Q1", fy: 2024, end: "2024-03-31", val: 10, form: "10-Q", filed: "2024-05-01" },
              { fp: "FY", fy: 2024, end: "2024-12-31", val: 40, form: "10-K", filed: "2025-02-01" },
              { fp: "FY", fy: 2023, end: "2023-12-31", val: 30, form: "10-K", filed: "2024-02-01" },
            ],
          },
        },
      },
      ["Revenues"],
    );
    expect(rows.map((row) => row.fy)).toEqual([2023, 2024]);
  });

  it("keys annual figures by period end and keeps every filed version", () => {
    const rows = annualSeries(
      {
        Revenues: {
          units: {
            USD: [
              // FY2024 10-K: the current year and two comparatives, all tagged fy 2024.
              { fp: "FY", fy: 2024, start: "2022-01-01", end: "2022-12-31", val: 20, form: "10-K", filed: "2025-02-01" },
              { fp: "FY", fy: 2024, start: "2023-01-01", end: "2023-12-31", val: 31, form: "10-K", filed: "2025-02-01" },
              { fp: "FY", fy: 2024, start: "2024-01-01", end: "2024-12-31", val: 40, form: "10-K", filed: "2025-02-01" },
              // FY2023 10-K: the original 2023 figure, later restated to 31.
              { fp: "FY", fy: 2023, start: "2023-01-01", end: "2023-12-31", val: 30, form: "10-K", filed: "2024-02-01" },
              // A quarter inside a 10-K is not a year.
              { fp: "FY", fy: 2024, start: "2024-10-01", end: "2024-12-31", val: 11, form: "10-K", filed: "2025-02-01" },
            ],
          },
        },
      },
      ["Revenues"],
    );
    expect(rows.map((r) => [r.fy, r.val])).toEqual([
      [2022, 20],
      [2023, 31],
      [2024, 40],
    ]);
    expect(rows[1]?.versions.map((v) => v.val)).toEqual([30, 31]);
  });

  it("uses only what had been filed by a date, at the value filed then", () => {
    const rows = [
      { fy: 2023, end: "2023-12-31", val: 31, filed: "2025-02-01", versions: [{ filed: "2024-02-01", val: 30 }, { filed: "2025-02-01", val: 31 }] },
      { fy: 2024, end: "2024-12-31", val: 40, filed: "2025-02-01", versions: [{ filed: "2025-02-01", val: 40 }] },
    ];
    const annuals = { revenue: rows, eps: [], cfo: [], capex: [], shares: [], dividendsPaid: [] };
    // Mid-2024: the 2024 year is over only on paper; nothing filed yet.
    expect(annualsAsOf(annuals, "2024-06-30").revenue.map((r) => [r.fy, r.val])).toEqual([[2023, 30]]);
    // After the next 10-K: the restated 2023 and the new 2024.
    expect(annualsAsOf(annuals, "2025-03-01").revenue.map((r) => [r.fy, r.val])).toEqual([
      [2023, 31],
      [2024, 40],
    ]);
    // A row saved before versions were kept counts 90 days after year end.
    const legacy = { ...annuals, revenue: [{ fy: 2024, end: "2024-12-31", val: 40, filed: "" }] };
    expect(annualsAsOf(legacy, "2025-03-01").revenue).toEqual([]);
    expect(annualsAsOf(legacy, "2025-04-01").revenue).toHaveLength(1);
  });

  it("never mixes currencies, and takes EPS only in dollars per share", () => {
    const facts = {
      facts: {
        "us-gaap": {
          Revenues: {
            units: {
              CNY: [
                { fp: "FY", fy: 2023, end: "2024-03-31", val: 900, form: "20-F", filed: "2024-06-01" },
                { fp: "FY", fy: 2024, end: "2025-03-31", val: 950, form: "20-F", filed: "2025-06-01" },
              ],
              USD: [{ fp: "FY", fy: 2024, end: "2025-03-31", val: 130, form: "20-F", filed: "2025-06-01" }],
            },
          },
          EarningsPerShareDiluted: {
            units: {
              "CNY/shares": [
                { fp: "FY", fy: 2024, end: "2025-03-31", val: 5.6, form: "20-F", filed: "2025-06-01" },
              ],
            },
          },
        },
      },
    };
    const annuals = annualsFromCompanyFacts(facts);
    // One currency for revenue: the unit with the most years (yuan here).
    expect(annuals.revenue.map((r) => r.val)).toEqual([900, 950]);
    // Yuan per ordinary share is not comparable with a dollar ADS price.
    expect(annuals.eps).toEqual([]);
  });

  describe("rebuy replay", () => {
    /** Flat at 100 for a day, then a path of [open, low, close]. */
    const bars = (path: Array<[number, number, number]>) => [
      ["2024-01-02", 100, 101, 99, 100, 1000] as [string, number, number, number, number, number],
      ...path.map(([o, l, c], k) => {
        const day = new Date(Date.UTC(2024, 0, 3 + k)).toISOString().slice(0, 10);
        return [day, o, Math.max(o, c) + 1, l, c, 1000] as [string, number, number, number, number, number];
      }),
    ];
    it("gains shares when the price comes back to the rebuy price", () => {
      const path = Array.from({ length: 70 }, (_, k): [number, number, number] => (k === 5 ? [95, 89, 90] : [98, 97, 98]));
      const gain = rebuyTrade(bars(path), [], 0, 90, 0.01);
      expect(gain).toBeCloseTo(98 / 90 - 1 - 0.01, 6);
    });
    it("buys back at the close after 63 sessions when it never gets there", () => {
      const path = Array.from({ length: 70 }, (_, k): [number, number, number] => [100 + k, 99 + k, 100 + k]);
      const gain = rebuyTrade(bars(path), [], 0, 90, 0.01);
      expect(gain).toBeCloseTo(100 / (100 + 63) - 1 - 0.01, 6);
    });
    it("counts dividends missed while out", () => {
      const path = Array.from({ length: 70 }, (_, k): [number, number, number] => (k === 5 ? [95, 89, 90] : [98, 97, 98]));
      const withDiv = rebuyTrade(bars(path), [{ date: "2024-01-05", amount: 2 }], 0, 90, 0.01);
      expect(withDiv).toBeCloseTo(98 / 90 - 1 - 0.01 - 2 / 98, 6);
    });
    it("skips a reading whose gap does not clear costs, and one the data cannot finish", () => {
      const flat = Array.from({ length: 70 }, (): [number, number, number] => [100, 99, 100]);
      expect(rebuyTrade(bars(flat), [], 0, 99.5, 0.01)).toBeNull();
      expect(rebuyTrade(bars(flat.slice(0, 10)), [], 0, 90, 0.01)).toBeNull();
    });
  });

  it("round-trips the short brief and never rewrites the tape payload", () => {
    const wire = compactBrief({
      asOf: "2026-09-24T00:00:00.000Z",
      gates: { income: true, growth: false, rebuy: true, exit: false },
      income: [
        {
          symbol: "itx.mc",
          sleeve: "income",
          role: "build",
          yield: 0.0312,
          years: 8,
          payout: 0.55,
          band: "cheap",
          price: 42,
          cheapPrice: 36,
          vol: 0.16,
          trendUp: true,
          why: "covered",
        },
      ],
      growth: [],
      held: [
        {
          symbol: "ULVR.L",
          sleeve: "income",
          role: "rich",
          band: "rich",
          price: 46.5,
          cheapPrice: 32,
          why: "rich",
          nearHigh: true,
        },
      ],
      incomeNote: null,
      growthNote: "The 12-month growth check has not cleared, so this list stays empty.",
    });
    const back = expandScoutBrief(wire);
    expect(back?.gates).toEqual({
      income: true,
      growth: false,
      rebuy: true,
      exit: false,
    });
    expect(back?.income[0]).toMatchObject({
      symbol: "ITX.MC",
      sleeve: "income",
      role: "build",
      band: "cheap",
      trendUp: true,
      why: "covered",
    });
    expect(back?.held[0]).toMatchObject({
      symbol: "ULVR.L",
      role: "rich",
      nearHigh: true,
    });
    expect(back?.growthNote).toMatch(/has not cleared/);
    const sql = sqlUpdateBrief(wire);
    expect(sql?.startsWith("UPDATE scout_tape_scores SET brief")).toBe(true);
    expect(sql).not.toMatch(/payload\s*=/);
    expect(sqlUpdateBrief({ blob: "x".repeat(120_000) })).toBeNull();
  });

  it("maps household legal names onto tickers and leaves SpaceX out", () => {
    const source = readFileSync(
      new URL("../../../packages/shared/src/tickers.ts", import.meta.url),
      "utf8",
    );
    const tickerByStock = tickerByStockFromSource(source);
    expect(tickerByStock.get("Adobe Inc")).toBe("ADBE");
    expect(tickerByStock.get("Unilever plc")).toBe("ULVR.L");
    const byName = new Map([["unilever plc", "WRONG"]]);
    expect(
      resolveBookSymbol({
        stock: "Unilever plc",
        key: "Alex|ISA|Unilever plc",
        tickerByKey: new Map(),
        tickerByStock,
        byName,
      }),
    ).toBe("ULVR.L");
    expect(
      resolveBookSymbol({
        stock: "Alibaba Group Holding Ltd ADS",
        key: "Sam|ISA|Alibaba Group Holding Ltd ADS",
        tickerByKey: new Map([["Sam|ISA|Alibaba Group Holding Ltd ADS", "BABA"]]),
        tickerByStock,
        byName,
      }),
    ).toBe("BABA");
    expect(
      resolveBookSymbol({
        stock: "SpaceX",
        key: "Alex|ISA|SpaceX",
        tickerByKey: new Map(),
        tickerByStock,
        byName,
      }),
    ).toBe("");
  });
});
