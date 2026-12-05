import { describe, expect, it } from "vitest";
import type { CryptoPosition } from "@investment-tracker/core";
import { cryptoChartSymbol } from "@/features/crypto/lib/cryptoPrices";
import { collectSymbolSyncEntries } from "./symbolSync";

const coin = (asset: string, quantity: number): CryptoPosition =>
  ({ id: asset, asset, quantity, costGbp: 100, person: "alex" }) as CryptoPosition;

describe("cryptoChartSymbol", () => {
  it("names one series per coin: the GBP pair when Yahoo lists one", () => {
    expect(cryptoChartSymbol("BTC")).toBe("BTC-GBP");
    expect(cryptoChartSymbol("eth")).toBe("ETH-GBP");
    expect(cryptoChartSymbol("XBT")).toBe("BTC-GBP");
  });

  it("falls back to the USD pair, never a guess that changes between calls", () => {
    expect(cryptoChartSymbol("SHIB")).toBe("SHIB-USD");
    expect(cryptoChartSymbol("NEWCOIN")).toBe("NEWCOIN-USD");
    expect(cryptoChartSymbol("NEWCOIN")).toBe(cryptoChartSymbol(" newcoin "));
  });
});

describe("collectSymbolSyncEntries", () => {
  it("lists held coins as held, so the weekly scan and alerts cover them", () => {
    const entries = collectSymbolSyncEntries({
      holdings: [],
      watchlist: [],
      getHoldingOverride: () => undefined,
      cryptoPositions: [coin("BTC", 0.5), coin("ETH", 2), coin("SOL", 0)],
    });
    expect(entries.filter((e) => e.source === "held")).toEqual([
      { symbol: "BTC-GBP", source: "held" },
      { symbol: "ETH-GBP", source: "held" },
    ]);
  });

  it("puts holdings first, so a long list cannot push coins past the server's 120 cap", () => {
    const watchlist = Array.from({ length: 130 }, (_, i) => ({ symbol: `W${i}` })) as never[];
    const entries = collectSymbolSyncEntries({
      holdings: [],
      watchlist,
      getHoldingOverride: () => undefined,
      cryptoPositions: [coin("BTC", 0.5)],
    });
    expect(entries.slice(0, 3).map((e) => e.symbol)).toEqual(["BTC-GBP", "VWRL.L", "VUAG.L"]);
    expect(entries[3]).toEqual({ symbol: "W0", source: "watch" });
  });

  it("still sends the benchmarks when there is no crypto", () => {
    const entries = collectSymbolSyncEntries({
      holdings: [],
      watchlist: [],
      getHoldingOverride: () => undefined,
    });
    expect(entries.map((e) => e.symbol)).toEqual(["VWRL.L", "VUAG.L"]);
  });
});
