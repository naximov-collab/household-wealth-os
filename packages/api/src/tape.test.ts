import { describe, expect, it, vi, afterEach } from "vitest";
import { barsSince, listStaleSymbols } from "./tape";
import { candleDay, fetchYahooDailyBars, fetchYahooHistory } from "./yahoo";
import type { DailyBar } from "./yahoo";

describe("listStaleSymbols", () => {
  it("puts anything not refreshed in 18 hours first, so watched tickers get their turn", async () => {
    let sql = "";
    let binds: unknown[] = [];
    const db = {
      prepare(q: string) {
        sql = q;
        return {
          bind(...a: unknown[]) {
            binds = a;
            return { all: async () => ({ results: [{ symbol: "NWG.L" }, { symbol: "not a ticker!" }] }) };
          },
        };
      },
    } as unknown as D1Database;
    const out = await listStaleSymbols(db, 3, new Date("2026-11-30T22:00:00Z"));
    expect(binds).toEqual(["2026-11-30T04:00:00.000Z", 3]);
    expect(sql.indexOf("updated_at, '') >= ?")).toBeLessThan(sql.indexOf("CASE s.source"));
    expect(out).toEqual(["NWG.L"]);
  });
});

describe("barsSince", () => {
  const sample: DailyBar[] = [
    ["2024-01-02", 10, 11, 9, 10.5, 100],
    ["2024-01-03", 10.5, 12, 10, 11, 110],
    ["2024-01-04", 11, 11.5, 10.8, 11.2, 90],
  ];

  it("returns the full series when since is null", () => {
    expect(barsSince(sample, null)).toEqual(sample);
  });

  it("keeps bars on or after the since day", () => {
    expect(barsSince(sample, "2024-01-03")).toEqual([
      sample[1],
      sample[2],
    ]);
  });
});

describe("candleDay", () => {
  it("uses the exchange offset so LSE midnights land on the local calendar day", () => {
    // 2024-01-02 00:00 London (GMT+0) = 1704153600 UTC
    expect(candleDay(1704153600, 0)).toBe("2024-01-02");
  });
});

describe("fetchYahooDailyBars", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns compact [day, o, h, l, c, v] rows and drops null closes", async () => {
    const body = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currency: "GBp", symbol: "VWRL.L", gmtoffset: 0 },
            timestamp: [1704153600, 1704240000, 1704326400],
            indicators: {
              quote: [
                {
                  open: [80, null, 82],
                  high: [81, 82, 83],
                  low: [79, 80, 81],
                  close: [80.5, null, 82.5],
                  volume: [1000, 2000, 1500],
                },
              ],
            },
          },
        ],
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const h = await fetchYahooDailyBars("VWRL.L", "1y");
    expect(h).toMatchObject({ symbol: "VWRL.L", currency: "GBp" });
    expect(h?.bars).toEqual([
      ["2024-01-02", 80, 81, 79, 80.5, 1000],
      ["2024-01-04", 82, 83, 81, 82.5, 1500],
    ]);
  });
});

describe("fetchYahooHistory interval=1d", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks Yahoo for daily closes", async () => {
    const body = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currency: "GBp", symbol: "VUAG.L", gmtoffset: 0 },
            timestamp: [1704153600],
            indicators: { quote: [{ close: [50.25] }] },
          },
        ],
      },
    });
    const fetchSpy = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const h = await fetchYahooHistory("VUAG.L", "5y", "1d");
    expect(h?.points).toEqual([[1704153600, 50.25]]);
    expect(String((fetchSpy.mock.calls[0] as unknown[])[0])).toContain(
      "interval=1d",
    );
  });
});
