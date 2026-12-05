import { describe, expect, it } from "vitest";
import type { CryptoPosition } from "@investment-tracker/core";
import {
  addDays,
  buildCryptoValueSeries,
  candleWeek,
  convertUsdPoints,
  parseHistoryBody,
  priceAtOrBefore,
  syntheticWeeklyHistory,
  weekOf,
  weeklyFromCandles,
} from "@/features/crypto/lib/cryptoHistory";
import {
  emptyCryptoHistory,
  historyByAsset,
  pruneCryptoHistory,
  upsertCryptoHistory,
  weeklyRefreshDue,
} from "@/features/crypto/lib/cryptoHistoryStore";
import { marksNeedWeeklyRefresh } from "@/features/crypto/lib/cryptoPrices";

describe("marksNeedWeeklyRefresh", () => {
  const today = new Date(2026, 8, 2, 9);
  it("refreshes when every held coin's mark is a week old or missing", () => {
    expect(marksNeedWeeklyRefresh([pos({ asset: "BTC", markAsOf: "2026-08-26" })], today)).toBe(true);
    expect(marksNeedWeeklyRefresh([pos({ asset: "BTC" })], today)).toBe(true);
    expect(marksNeedWeeklyRefresh([pos({ asset: "BTC", markAsOf: "2026-08-27" })], today)).toBe(false);
  });
  it("stays quiet when one coin is fresh, or nothing is held", () => {
    expect(
      marksNeedWeeklyRefresh(
        [pos({ asset: "BTC", markAsOf: "2026-09-01" }), pos({ asset: "MYCOIN", markAsOf: "2025-01-01" })],
        today,
      ),
    ).toBe(false);
    expect(marksNeedWeeklyRefresh([pos({ asset: "LUMP", quantity: 0, marketValueGbp: 5 })], today)).toBe(false);
    expect(marksNeedWeeklyRefresh([], today)).toBe(false);
  });
});

function pos(over: Partial<CryptoPosition> & { asset: string }): CryptoPosition {
  return {
    id: over.asset.toLowerCase(),
    quantity: 1,
    costGbp: 0,
    person: "alex",
    ...over,
  };
}

describe("week keys", () => {
  it("keys a crypto candle stamped Monday 00:00 UTC by that Monday", () => {
    // 2021-08-30T00:00Z is a Monday.
    expect(candleWeek(1630281600, 0)).toBe("2021-08-30");
  });

  it("keys an FX candle stamped Sunday 23:00 UTC (London midnight) by the Monday", () => {
    // 2021-08-29T23:00Z = 2021-08-30T00:00 London (BST).
    expect(candleWeek(1630278000, 3600)).toBe("2021-08-30");
  });

  it("folds a mid-week running candle into its Monday", () => {
    // Wednesday 2026-09-02T07:35Z → week of Monday 31 Aug.
    expect(candleWeek(1788680118, 0)).toBe("2026-08-31");
    expect(weekOf(new Date(2026, 8, 2, 9))).toBe("2026-08-31");
    expect(weekOf(new Date(2026, 8, 6, 23))).toBe("2026-08-31");
    expect(weekOf(new Date(2026, 8, 7, 0, 5))).toBe("2026-09-07");
  });

  it("adds days across a month end", () => {
    expect(addDays("2026-08-31", 6)).toBe("2026-09-06");
    expect(addDays("2026-08-31", -7)).toBe("2026-08-24");
  });
});

describe("weeklyFromCandles / parseHistoryBody", () => {
  it("keeps one point per week, the later candle winning, oldest first", () => {
    const pts = weeklyFromCandles(
      [
        [1630886400, 33285.6], // Mon 6 Sep 2021
        [1630281600, 37346.3], // Mon 30 Aug 2021
        [1630454400, 36000], // Wed 1 Sep 2021 — same week as 30 Aug, later
        [1631491200, 0], // zero close is a gap
      ],
      0,
    );
    expect(pts).toEqual([
      { week: "2021-08-30", gbp: 36000 },
      { week: "2021-09-06", gbp: 33285.6 },
    ]);
  });

  it("reads both the Worker body and Yahoo's raw chart body", () => {
    const worker = parseHistoryBody({
      symbol: "BTC-GBP",
      currency: "GBP",
      gmtoffset: 0,
      points: [[1630281600, 37346.3]],
    });
    expect(worker).toEqual({ currency: "GBP", gmtoffset: 0, candles: [[1630281600, 37346.3]] });
    const raw = parseHistoryBody({
      chart: {
        result: [
          {
            meta: { currency: "USD", gmtoffset: 0 },
            timestamp: [1630281600, 1630886400],
            indicators: { quote: [{ close: [1.5, null] }] },
          },
        ],
      },
    });
    expect(raw).toEqual({ currency: "USD", gmtoffset: 0, candles: [[1630281600, 1.5]] });
    expect(parseHistoryBody({ chart: { result: [] } })).toBeNull();
    expect(parseHistoryBody(null)).toBeNull();
  });
});

describe("USD conversion", () => {
  it("uses the same week's USD/GBP close, else the nearest earlier one", () => {
    const fx = [
      { week: "2026-08-17", gbp: 0.8 },
      { week: "2026-08-31", gbp: 0.75 },
    ];
    const out = convertUsdPoints(
      [
        { week: "2026-08-10", gbp: 100 }, // before any FX week → first FX rate
        { week: "2026-08-17", gbp: 100 },
        { week: "2026-08-24", gbp: 100 }, // no FX that week → 17 Aug rate
        { week: "2026-08-31", gbp: 100 },
      ],
      fx,
    );
    expect(out.map((p) => p.gbp)).toEqual([80, 80, 80, 75]);
    expect(priceAtOrBefore(fx, "2026-08-01")).toBeNull();
  });
});

describe("buildCryptoValueSeries", () => {
  const today = new Date(2026, 8, 2, 9); // Wed 2 Sep 2026 → running week Mon 31 Aug
  const btc = [
    { week: "2026-08-10", gbp: 50_000 },
    { week: "2026-08-17", gbp: 52_000 },
    { week: "2026-08-24", gbp: 51_000 },
    { week: "2026-08-31", gbp: 57_000 }, // running week: not a closed point
  ];
  const eth = [
    { week: "2026-08-17", gbp: 2_000 },
    { week: "2026-08-24", gbp: 2_100 },
  ];

  it("prices today's coins at each closed week, dated by the Sunday, then adds today", () => {
    const series = buildCryptoValueSeries({
      positions: [pos({ asset: "BTC", quantity: 0.5, priceGbp: 57_000 })],
      history: { BTC: btc },
      today,
      currentGbp: 28_500,
    });
    expect(series).toEqual([
      { date: "2026-08-16", valueGbp: 25_000 },
      { date: "2026-08-23", valueGbp: 26_000 },
      { date: "2026-08-30", valueGbp: 25_500 },
      { date: "2026-09-02", valueGbp: 28_500, today: true },
    ]);
  });

  it("starts where every tracked coin has a price and sums positions of one coin", () => {
    const series = buildCryptoValueSeries({
      positions: [
        pos({ asset: "BTC", quantity: 0.5 }),
        pos({ id: "btc2", asset: "btc", quantity: 0.5, venue: "Cold" }),
        pos({ asset: "ETH", quantity: 10 }),
      ],
      history: { BTC: btc, ETH: eth },
      today,
      currentGbp: 80_000,
    });
    expect(series.map((p) => p.date)).toEqual(["2026-08-23", "2026-08-30", "2026-09-02"]);
    expect(series[0].valueGbp).toBe(52_000 + 20_000);
    expect(series[1].valueGbp).toBe(51_000 + 21_000);
  });

  it("carries a coin without weekly history flat at its current value", () => {
    const series = buildCryptoValueSeries({
      positions: [
        pos({ asset: "BTC", quantity: 1 }),
        pos({ asset: "MYCOIN", quantity: 100, priceGbp: 3 }),
        pos({ asset: "LUMP", quantity: 0, marketValueGbp: 700 }),
      ],
      history: { BTC: btc },
      today,
      currentGbp: 58_000,
    });
    expect(series[0]).toEqual({ date: "2026-08-16", valueGbp: 50_000 + 300 + 700 });
  });

  it("forward-fills a coin with a sparse feed instead of dropping the week", () => {
    const sparse = [
      { week: "2026-08-10", gbp: 10 },
      { week: "2026-08-24", gbp: 12 },
    ];
    const series = buildCryptoValueSeries({
      positions: [pos({ asset: "BTC", quantity: 1 }), pos({ asset: "PEPE", quantity: 1 })],
      history: { BTC: btc, PEPE: sparse },
      today,
      currentGbp: 1,
    });
    expect(series.map((p) => p.valueGbp)).toEqual([50_010, 52_010, 51_012, 1]);
  });

  it("is just today when nothing has a history", () => {
    expect(
      buildCryptoValueSeries({
        positions: [pos({ asset: "BTC", quantity: 1, priceGbp: 5 })],
        history: {},
        today,
        currentGbp: 5,
      }),
    ).toEqual([{ date: "2026-09-02", valueGbp: 5, today: true }]);
  });
});

describe("syntheticWeeklyHistory", () => {
  it("is deterministic, weekly, ends last week and moves", () => {
    const today = new Date(2026, 8, 2);
    const a = syntheticWeeklyHistory("BTC", 52_000, 52, today);
    const b = syntheticWeeklyHistory("BTC", 52_000, 52, today);
    expect(a).toEqual(b);
    expect(a).toHaveLength(52);
    expect(a[a.length - 1].week).toBe("2026-08-24");
    expect(a[0].week).toBe("2025-09-01");
    const moves = a.slice(1).map((p, i) => Math.abs(p.gbp / a[i].gbp - 1));
    expect(Math.max(...moves)).toBeGreaterThan(0.03);
    expect(a.every((p) => p.gbp > 0)).toBe(true);
  });
});

describe("crypto history store", () => {
  it("merges fresh weeks over stored ones and keeps weeks outside the new window", () => {
    const now = new Date("2026-09-01T10:00:00Z");
    let bag = upsertCryptoHistory(
      emptyCryptoHistory(),
      "BTC",
      [
        { week: "2021-08-30", gbp: 37346.296875 },
        { week: "2026-08-31", gbp: 57_000 }, // running week at fetch time
      ],
      { symbol: "BTC-GBP", now },
    );
    bag = upsertCryptoHistory(
      bag,
      "BTC",
      [
        { week: "2026-08-31", gbp: 57_500 }, // final close replaces the partial one
        { week: "2026-09-07", gbp: 58_000 },
      ],
      { now: new Date("2026-09-08T10:00:00Z") },
    );
    expect(historyByAsset(bag)).toEqual({
      BTC: [
        { week: "2021-08-30", gbp: 37346.3 },
        { week: "2026-08-31", gbp: 57_500 },
        { week: "2026-09-07", gbp: 58_000 },
      ],
    });
    expect(bag.series[0]).toMatchObject({
      id: "BTC",
      symbol: "BTC-GBP",
      updatedAt: "2026-09-08T10:00:00.000Z",
    });
  });

  it("keeps an empty row for a coin Yahoo cannot price, so retries are weekly too", () => {
    const bag = upsertCryptoHistory(emptyCryptoHistory(), "MYCOIN", [], {
      now: new Date("2026-09-01T10:00:00Z"),
    });
    expect(bag.series).toEqual([
      { id: "MYCOIN", asset: "MYCOIN", weeks: [], gbp: [], updatedAt: "2026-09-01T10:00:00.000Z" },
    ]);
    expect(historyByAsset(bag)).toEqual({ MYCOIN: [] });
    expect(weeklyRefreshDue(bag.series[0], new Date(2026, 8, 2))).toBe(false);
  });

  it("is due once a week: refreshed in an earlier week, missing, or never", () => {
    const today = new Date(2026, 8, 2, 9); // Wed 2 Sep
    const row = (updatedAt: string) => ({
      id: "BTC",
      asset: "BTC",
      weeks: [],
      gbp: [],
      updatedAt,
    });
    expect(weeklyRefreshDue(undefined, today)).toBe(true);
    expect(weeklyRefreshDue(row("2026-08-30T20:00:00"), today)).toBe(true); // last Sunday
    expect(weeklyRefreshDue(row("2026-08-31T00:10:00"), today)).toBe(false); // this Monday
    expect(weeklyRefreshDue(row("2026-09-02T08:00:00"), today)).toBe(false);
    expect(weeklyRefreshDue(row("garbage"), today)).toBe(true);
  });

  it("prunes coins no longer held", () => {
    let bag = upsertCryptoHistory(emptyCryptoHistory(), "BTC", [{ week: "2026-08-24", gbp: 1 }]);
    bag = upsertCryptoHistory(bag, "DOGE", [{ week: "2026-08-24", gbp: 1 }]);
    expect(pruneCryptoHistory(bag, ["BTC"]).series.map((r) => r.id)).toEqual(["BTC"]);
    expect(pruneCryptoHistory(bag, ["BTC", "DOGE"])).toBe(bag);
  });
});
