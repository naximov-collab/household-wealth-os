import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchYahooHistory, isYahooSymbol } from "./yahoo";

describe("fetchYahooHistory", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns [t, close] pairs with the exchange offset and drops null candles", async () => {
    const body = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currency: "GBP", symbol: "BTC-GBP", gmtoffset: 0 },
            timestamp: [1630281600, 1630886400, 1631491200, 1632096000],
            indicators: { quote: [{ close: [37346.3, null, 34424.0, 0] }] },
          },
        ],
      },
    });
    const fetchSpy = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const h = await fetchYahooHistory("BTC-GBP", "5y", "1wk");
    expect(h).toMatchObject({ symbol: "BTC-GBP", currency: "GBP", gmtoffset: 0 });
    expect(h?.points).toEqual([
      [1630281600, 37346.3],
      [1631491200, 34424.0],
    ]);
    const url = String((fetchSpy.mock.calls[0] as unknown[])[0]);
    expect(url).toBe(
      "https://query1.finance.yahoo.com/v8/finance/chart/BTC-GBP?range=5y&interval=1wk",
    );
  });

  it("adds the dividends paid when asked, and asks Yahoo for them", async () => {
    const body = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currency: "GBP", symbol: "VWRL.L", gmtoffset: 0 },
            timestamp: [1630281600, 1630886400],
            events: { dividends: { "1630500000": { amount: 0.42, date: 1630500000 }, "1630000000": { amount: 0.3, date: 1630000000 }, bad: { amount: -1, date: 5 } } },
            indicators: { quote: [{ close: [100, 101] }] },
          },
        ],
      },
    });
    const fetchSpy = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const h = await fetchYahooHistory("VWRL.L", "10y", "1wk", { dividends: true });
    expect(h?.dividends).toEqual([
      [1630000000, 0.3],
      [1630500000, 0.42],
    ]);
    expect(String((fetchSpy.mock.calls[0] as unknown[])[0])).toBe(
      "https://query1.finance.yahoo.com/v8/finance/chart/VWRL.L?range=10y&interval=1wk&events=div",
    );
    const plain = await fetchYahooHistory("VWRL.L", "5y", "1wk");
    expect(plain && "dividends" in plain).toBe(false);
  });

  it("is null when Yahoo has no usable candles", async () => {
    const body = JSON.stringify({
      chart: { result: [{ meta: {}, timestamp: [1], indicators: { quote: [{ close: [null] }] } }] },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
    expect(await fetchYahooHistory("PEPE-USD", "1y", "1wk")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    expect(await fetchYahooHistory("PEPE-USD", "1y", "1wk")).toBeNull();
  });
});

describe("isYahooSymbol", () => {
  it("accepts ordinary tickers and FX pairs", () => {
    expect(isYahooSymbol("VWRL.L")).toBe(true);
    expect(isYahooSymbol("BRK-B")).toBe(true);
    expect(isYahooSymbol("USDGBP=X")).toBe(true);
    expect(isYahooSymbol("BTC-GBP")).toBe(true); // coins from the Crypto page sync as held
    expect(isYahooSymbol("^GSPC")).toBe(true);
    expect(isYahooSymbol("ETH-GBP")).toBe(true);
    expect(isYahooSymbol("ETH-USD")).toBe(true);
  });

  it("rejects junk that must not be interpolated into Yahoo URLs", () => {
    expect(isYahooSymbol("")).toBe(false);
    expect(isYahooSymbol("https://evil.example")).toBe(false);
    expect(isYahooSymbol("../etc/passwd")).toBe(false);
    expect(isYahooSymbol("A".repeat(40))).toBe(false);
  });
});
