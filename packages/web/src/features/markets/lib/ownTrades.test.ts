import { describe, expect, it } from "vitest";
import type { DailyBar, PortfolioEvent } from "@investment-tracker/engine";
import type { LongHistory } from "@/features/markets/lib/longHistory";
import { summariseOwnTrades, topThreeShare, tradeOutcomes } from "@/features/markets/lib/ownTrades";

/** Weekly bars from 2019-01-07, one close per week. */
function weekly(closes: number[]): LongHistory {
  const start = Date.UTC(2019, 0, 7);
  const bars: DailyBar[] = closes.map((c, k) => {
    const day = new Date(start + k * 7 * 86_400_000).toISOString().slice(0, 10);
    return [day, c, c, c, c, 0];
  });
  return { bars, dividends: [], currency: "USD" };
}

const ev = (stock: string, dt: string, kind: "BUY" | "SELL"): PortfolioEvent =>
  ({ dt, kind, stock, account: "ISA", qty: 1, cash: kind === "BUY" ? -100 : 100 }) as unknown as PortfolioEvent;

// 160 weeks. WIN doubles over the year after week 60; LAG is flat; the market rises 10% a year.
const market = weekly(Array.from({ length: 160 }, (_, k) => 100 * 1.1 ** (k / 52)));
const win = weekly(Array.from({ length: 160 }, (_, k) => (k <= 60 ? 50 + k : 110 * 2 ** ((k - 60) / 52))));
const lag = weekly(Array.from({ length: 160 }, () => 100));
const history = { WIN: win, LAG: lag, SPY: market };
const meta = { Winner: { ticker: "WIN", ccy: "USD", scale: 1 }, Laggard: { ticker: "LAG", ccy: "USD", scale: 1 }, Gone: null };
const week = (k: number) => win.bars[k]![0];

describe("looking back at your own trades", () => {
  const events = [
    ev("Winner", week(60), "BUY"),
    ev("Winner", week(60), "BUY"), // the same day in another account counts once
    ev("Laggard", week(60), "BUY"),
    ev("Laggard", week(70), "SELL"),
    ev("Gone", week(60), "BUY"),
  ];
  const { outcomes, unpriced } = tradeOutcomes(events, meta as never, history);

  it("measures each trade against its market over the next 12 months, once per day and side", () => {
    expect(outcomes.map((o) => [o.stock, o.kind])).toEqual([
      ["Winner", "BUY"],
      ["Laggard", "BUY"],
      ["Laggard", "SELL"],
    ]);
    const w = outcomes[0]!;
    expect(w.vs.m12).toBeCloseTo(1 - 0.1, 2);
    expect(w.year!.share).toBeCloseTo(1, 2);
    expect(w.year!.market).toBeCloseTo(0.1, 2);
    expect(outcomes[1]!.vs.m12).toBeCloseTo(-0.1, 2);
    expect(unpriced).toEqual(["Gone"]);
  });

  it("records the chart on the day bought", () => {
    const w = outcomes[0]!;
    expect(w.mom).toBeCloseTo((50 + 56) / (50 + 8) - 1, 6);
    expect(w.aboveAvg).toBe(true);
    expect(w.offHigh).toBe(0);
  });

  it("summarises wins, sells that kept rising, and how winners looked", () => {
    const s = summariseOwnTrades(outcomes);
    expect(s.buys).toMatchObject({ measured: 2, beat: 1 });
    expect(s.sells).toEqual({ measured: 1, keptRising: 0 });
    expect(s.profile.winners.n).toBe(1);
    expect(s.profile.winners.aboveAvg).toBe(1);
    expect(s.best[0]!.stock).toBe("Winner");
    expect(s.worst[0]!.stock).toBe("Laggard");
  });

  it("works out how much of the gain came from the top three", () => {
    expect(topThreeShare([100, 50, 30, 10, 10])).toBeCloseTo(0.9, 9);
    expect(topThreeShare([-5, 2])).toBeNull();
  });
});
