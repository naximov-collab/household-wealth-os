import { describe, expect, it } from "vitest";
import type { CoinLab, CoinRule } from "@/features/markets/lib/scoutCandleTypes";
import { coinRuleFor, trendLine, trendRecord, trendVerdict } from "@/features/crypto/lib/coinTrendCopy";

const rule = (over: Partial<NonNullable<CoinRule["backtest"]>> = {}): CoinRule => ({
  id: "sma200",
  name: "200-day average",
  rules: "r",
  now: { in: false, since: "2026-11-12", average: 53411.6, close: 45813.8 },
  backtest: {
    from: "2015-04-04",
    years: 11.7,
    coinsVsHold: 0.72,
    quarters: 45,
    ahead: 9,
    level: 15,
    behind: 21,
    t: -0.38,
    holdoutEdge: -0.01,
    tradesPerYear: 6.6,
    inShare: 0.6,
    maxDd: 0.7,
    holdMaxDd: 0.82,
    proven: false,
    curve: [],
    ...over,
  },
  live: null,
});

describe("coin trend copy", () => {
  it("says where the coin stands, with the price and the line", () => {
    expect(trendLine(rule())).toBe("Below its 200-day average since 12 Nov 2026 (£45,814 against £53,412)");
  });

  it("says fewer coins when the rule lost them, not proven when it gained without proof", () => {
    expect(trendVerdict(rule())).toBe("Has left fewer coins than holding");
    expect(trendVerdict(rule({ coinsVsHold: 3.11 }))).toBe("Not statistically proven to work");
    expect(trendVerdict(rule({ coinsVsHold: 3.11, proven: true }))).toBe("Proven to work");
  });

  it("states the record and the cost assumption", () => {
    expect(trendRecord(rule(), 0.0075)).toBe(
      "Over 12 years, selling below the line and buying back above it ended with 0.72× the coins of simply holding; ahead in 9 of 45 quarters, level in 15, behind in 21. Assumes 0.75% each way; every sale is taxable.",
    );
  });

  it("finds the card's rule by coin", () => {
    const lab: CoinLab = { asOf: "", cost: 0.0075, frozen: "2026-12-01", note: "", coins: [{ symbol: "BTC-GBP", name: "Bitcoin", rules: [rule()] }] };
    expect(coinRuleFor(lab, "btc-gbp")?.id).toBe("sma200");
    expect(coinRuleFor(lab, "SOL-GBP")).toBeNull();
  });
});
