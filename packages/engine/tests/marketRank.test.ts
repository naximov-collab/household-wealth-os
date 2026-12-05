import { describe, expect, it } from "vitest";
import type { DailyBar } from "../src/tape.js";
import {
  convictionScore,
  momentum121,
  momentum121At,
  rankBand,
  rankPool,
  stepList,
  totalReturnIndex,
} from "../src/marketRank.js";

function bars(closes: number[]): DailyBar[] {
  const day = new Date("2020-01-01T00:00:00Z");
  return closes.map((c) => {
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
    const iso = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    return [iso, c, c, c, c, 1000];
  });
}

describe("12-1 momentum", () => {
  it("is the return from a year ago to a month ago, leaving out the latest month", () => {
    // 252 sessions rising 100 -> ~200, then a month that halves the price.
    const closes = [
      ...Array.from({ length: 253 }, (_, i) => 100 + (100 * i) / 252),
      ...Array.from({ length: 21 }, () => 100),
    ];
    const b = bars(closes);
    const mom = momentum121(b);
    const i = b.length - 1;
    expect(mom).toBeCloseTo(closes[i - 21]! / closes[i - 252]! - 1, 9);
  });

  it("uses nothing after a month before the day", () => {
    const base = Array.from({ length: 300 }, (_, i) => 100 + i);
    const changed = [...base.slice(0, 280), ...base.slice(280).map((c) => c * 3)];
    const i = 299;
    const a = momentum121At(totalReturnIndex(bars(base)), i);
    const b = momentum121At(totalReturnIndex(bars(changed)), i);
    expect(a).toBe(b);
  });

  it("counts dividends, including one dated on a non-trading day", () => {
    const b = bars(Array.from({ length: 300 }, () => 100));
    const saturday = "2020-03-07";
    const idx = totalReturnIndex(b, [{ date: saturday, amount: 2 }]);
    expect(idx.tr[idx.tr.length - 1]).toBeCloseTo(1.02, 9);
  });

  it("refuses a window with a bad print", () => {
    const closes = Array.from({ length: 300 }, () => 100);
    closes[100] = 1;
    expect(momentum121(bars(closes))).toBeNull();
  });
});

describe("pooled ranking", () => {
  const rows = [
    ...Array.from({ length: 20 }, (_, k) => ({ symbol: `US${k}`, market: "SPY", mom: k / 10 })),
    ...Array.from({ length: 20 }, (_, k) => ({ symbol: `UK${k}`, market: "ISF.L", mom: k / 100 })),
  ];

  it("ranks within each market, so a calm market's leader ranks with a hot market's", () => {
    const ranked = rankPool(rows);
    const top = ranked.slice(0, 2).map((r) => r.symbol).sort();
    expect(top).toEqual(["UK19", "US19"]);
    expect(ranked[0]!.pct).toBe(1);
    expect(ranked.at(-1)!.rank).toBe(40);
  });

  it("leaves out a market with too few names", () => {
    const ranked = rankPool([...rows, { symbol: "JP1", market: "JP", mom: 9 }]);
    expect(ranked.some((r) => r.symbol === "JP1")).toBe(false);
  });
});

describe("the buffer", () => {
  const ranking = (order: string[]) => order.map((symbol, i) => ({ symbol, market: "SPY", mom: 1, pct: 1, rank: i + 1 }));
  const names = Array.from({ length: 40 }, (_, k) => `S${k}`);

  it("fills the list from the top 10", () => {
    const { members, joined } = stepList([], ranking(names));
    expect(members).toEqual(names.slice(0, 10));
    expect(joined).toHaveLength(10);
  });

  it("keeps a member that slips to 14th, and drops one below 30th", () => {
    const yesterday = names.slice(0, 10);
    const rest = names.filter((s) => s !== "S0" && s !== "S9");
    // S0 is now 14th, S9 is now 31st.
    const today = [...rest.slice(0, 13), "S0", ...rest.slice(13, 29), "S9", ...rest.slice(29)];
    const { members, left, joined } = stepList(yesterday, ranking(today));
    expect(members).toContain("S0");
    expect(left).toEqual(["S9"]);
    expect(joined).toEqual(["S10"]);
  });

  it("drops a member a tested sell forces out", () => {
    const { members, left } = stepList(names.slice(0, 10), ranking(names), undefined, new Set(["S3"]));
    expect(members).not.toContain("S3");
    expect(left).toEqual(["S3"]);
  });
});

describe("conviction", () => {
  it("is the hit rate pulled towards 50 by how few cases there are", () => {
    expect(convictionScore(0, 0)).toBe(50);
    expect(convictionScore(9, 10)).toBe(54);
    expect(convictionScore(640, 1000)).toBe(63);
  });

  it("bands a rank by its share of the pool", () => {
    expect(rankBand(5, 1000)).toBe("top1");
    expect(rankBand(25, 1000)).toBe("top3");
    expect(rankBand(250, 1000)).toBe("top30");
    expect(rankBand(900, 1000)).toBe("rest");
  });
});

describe("bad dividend records", () => {
  it("ignores a dividend bigger than a quarter of the price", () => {
    const b = bars(Array.from({ length: 30 }, () => 1));
    const idx = totalReturnIndex(b, [{ date: b[10]![0], amount: 75 }]);
    expect(idx.tr.at(-1)).toBe(1);
  });
});
