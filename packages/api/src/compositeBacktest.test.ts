import { describe, expect, it } from "vitest";
import {
  cleanWindow,
  compositeEvidence,
  compositeSamples,
  compositeScores,
  fundamentalsAt,
  momentum121,
  monthEndDays,
  percentileRanks,
  splitEvents,
  splitFactorSince,
  topPicks,
  trailingVol,
  turnoverCost,
} from "../../../scripts/scout-composite-backtest.mjs";

type Bar = [string, number, number, number, number, number];

/** Deterministic noise so the tests never flake. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function walk(n: number, seed = 1, drift = 0.0003): Bar[] {
  const r = rng(seed);
  const out: Bar[] = [];
  let c = 100;
  const start = Date.UTC(2017, 0, 2);
  for (let k = 0; k < n; k++) {
    c *= 1 + drift + (r() - 0.5) * 0.03;
    const day = new Date(start + k * 86_400_000).toISOString().slice(0, 10);
    out.push([day, c, c, c, c, 1000]);
  }
  return out;
}

describe("price scores use only the past", () => {
  const bars = walk(400);
  const i = 320;

  it("12-1 momentum ignores the last month and everything after the day", () => {
    const base = momentum121(bars, [], i);
    expect(base).not.toBeNull();
    const changed = bars.map((b, k) => (k > i - 21 ? ([b[0], 1, 1, 1, b[4] * 1.3, 1] as Bar) : b));
    expect(momentum121(changed, [], i)).toBeCloseTo(base as number, 12);
    // Exactly the return from a year back to a month back.
    expect(base).toBeCloseTo(bars[i - 21][4] / bars[i - 252][4] - 1, 12);
  });

  it("volatility ignores bars after the day", () => {
    const base = trailingVol(bars, i);
    const later = bars.map((b, k) => (k > i ? ([b[0], 1, 1, 1, b[4] * (k % 2 ? 1.2 : 0.8), 1] as Bar) : b));
    expect(trailingVol(later, i)).toBe(base);
  });

  it("drops bad prints and flat, stale series", () => {
    const glitch = bars.map((b, k) => (k === i - 10 ? ([b[0], 1, 1, 1, b[4] * 100, 1] as Bar) : b));
    expect(cleanWindow(glitch, i - 252, i)).toBe(false);
    expect(trailingVol(glitch, i)).toBeNull();
    expect(momentum121(glitch, [], i)).not.toBeNull(); // the glitch sits in the skipped month
    const flat = bars.map((b, k) => (k % 3 === 0 && k > 0 ? ([b[0], 1, 1, 1, bars[k - 1][4], 1] as Bar) : b));
    expect(trailingVol(flat, i)).toBeNull();
  });

  it("forms on the last session of each month", () => {
    expect(monthEndDays(walk(70)).slice(0, 2)).toEqual(["2017-01-31", "2017-02-28"]);
  });
});

/** A company that split 4-for-1 between its 2019 and 2020 annual reports. */
const annuals = {
  revenue: [
    { fy: 2018, end: "2018-12-31", val: 1000, versions: [{ filed: "2019-02-15", val: 1000 }] },
    { fy: 2019, end: "2019-12-31", val: 1200, versions: [{ filed: "2020-02-15", val: 1200 }] },
  ],
  eps: [
    {
      fy: 2018,
      end: "2018-12-31",
      val: 0.5,
      versions: [
        { filed: "2019-02-15", val: 2 },
        { filed: "2020-02-15", val: 0.5 },
      ],
    },
    { fy: 2019, end: "2019-12-31", val: 0.6, versions: [{ filed: "2020-02-15", val: 0.6 }] },
  ],
  cfo: [
    { fy: 2018, end: "2018-12-31", val: 300, versions: [{ filed: "2019-02-15", val: 300 }] },
    { fy: 2019, end: "2019-12-31", val: 400, versions: [{ filed: "2020-02-15", val: 400 }] },
  ],
  capex: [
    { fy: 2018, end: "2018-12-31", val: -100, versions: [{ filed: "2019-02-15", val: -100 }] },
    { fy: 2019, end: "2019-12-31", val: -160, versions: [{ filed: "2020-02-15", val: -160 }] },
  ],
  shares: [
    {
      fy: 2018,
      end: "2018-12-31",
      val: 400,
      versions: [
        { filed: "2019-02-15", val: 100 },
        { filed: "2020-02-15", val: 400 },
      ],
    },
    { fy: 2019, end: "2019-12-31", val: 400, versions: [{ filed: "2020-02-15", val: 400 }] },
  ],
  dividendsPaid: [],
};

describe("point-in-time fundamentals", () => {
  const events = splitEvents(annuals);

  it("reads the split off the restated share count", () => {
    expect(events).toEqual([{ after: "2019-02-15", filed: "2020-02-15", factor: 4 }]);
    expect(splitFactorSince(events, "2019-02-15")).toBe(4);
    expect(splitFactorSince(events, "2020-02-15")).toBe(1);
  });

  it("restates as-filed EPS to today's split-adjusted units", () => {
    // Mid-2019 the only filing is the 2018 one: EPS 2.00 in old shares is 0.50
    // in today's. Price 10 (adjusted) gives a 5% earnings yield, not 20%.
    const f = fundamentalsAt(annuals, events, "2019-06-28", 10);
    expect(f.ep).toBeCloseTo(0.05, 10);
    expect(f.fcfYield).toBeCloseTo(200 / 400 / 10, 10);
    expect(f.fcfMargin).toBeCloseTo(0.2, 10);
    // Income 0.5 x 400 = 200 against cash flow 300: cash-backed.
    expect(f.accrual).toBeCloseTo((300 - 200) / 500, 10);
  });

  it("cannot see a filing made on or after the formation day", () => {
    const before = fundamentalsAt(annuals, events, "2020-02-15", 10);
    expect(before.ep).toBeCloseTo(0.05, 10); // still the 2018 year
    const after = fundamentalsAt(annuals, events, "2020-02-18", 10);
    expect(after.ep).toBeCloseTo(0.06, 10);
    expect(fundamentalsAt(annuals, events, "2019-01-31", 10).ep).toBeNull();
  });

  it("does not use annuals that have gone stale", () => {
    expect(fundamentalsAt(annuals, events, "2021-09-30", 10).ep).toBeNull();
  });

  it("does not mistake one restated EPS for a split", () => {
    const restated = {
      ...annuals,
      shares: [],
      eps: [annuals.eps[0], { ...annuals.eps[1], versions: [{ filed: "2020-02-15", val: 0.6 }, { filed: "2021-02-15", val: 0.3 }] }],
    };
    // 2018's EPS halving to a quarter is one row only once shares are gone.
    expect(splitEvents({ ...restated, eps: [restated.eps[1]] })).toEqual([]);
  });
});

describe("ranking and costs", () => {
  it("ranks with ties sharing a rank", () => {
    expect(percentileRanks([3, 1, 2, 2])).toEqual([1, 0, 0.5, 0.5]);
  });

  it("blends four ranks a quarter each, and needs all four", () => {
    const rows = [
      { symbol: "A", mom: 0.3, vol: 0.01, ep: 0.08, fcfYield: 0.08, fcfMargin: 0.3, accrual: 0.3 },
      { symbol: "B", mom: 0.1, vol: 0.02, ep: 0.04, fcfYield: 0.04, fcfMargin: 0.1, accrual: 0.1 },
      { symbol: "C", mom: 0.2, vol: 0.03, ep: null, fcfYield: 0.04, fcfMargin: 0.1, accrual: 0.1 },
    ];
    const scored = compositeScores(rows, "blend");
    expect(scored.map((s) => s.row.symbol)).toEqual(["A", "B"]);
    expect(scored[0].score).toBe(1);
    expect(topPicks(compositeScores(rows, "momentum"), 0.1).map((s) => s.row.symbol)).toEqual(["A"]);
    expect(topPicks(compositeScores(rows, "lowvol"), 0.5).map((s) => s.row.symbol)).toEqual(["A", "B"]);
  });

  it("charges half a round trip to buy and half to sell", () => {
    expect(turnoverCost("MSFT", false, false)).toBeCloseTo(0.015, 12);
    expect(turnoverCost("MSFT", true, true)).toBe(0);
    expect(turnoverCost("ULVR.L", false, true)).toBeCloseTo(0.005, 12);
  });
});

/**
 * Forty names over eight years of month-ends. `edge(rank)` is the extra
 * return of a name by its momentum rank; `market` the whole universe's
 * excess over the index each month.
 */
function universe(edge: (rank: number) => number, market: number, seed = 7) {
  const r = rng(seed);
  const calendar: string[] = [];
  for (let y = 2017; y <= 2024; y++) for (let m = 1; m <= 12; m++) calendar.push(`${y}-${String(m).padStart(2, "0")}-28`);
  const byDay = new Map<number, Array<Record<string, unknown>>>();
  calendar.forEach((day, k) => {
    const quarterShock = (r() - 0.5) * 0.02;
    const rows = Array.from({ length: 40 }, (_, n) => {
      // Ranks drift slowly, so picks turn over now and then.
      const mom = ((n + Math.floor(k / 6)) % 40) / 39;
      const noise = () => (r() - 0.5) * 0.06;
      return {
        symbol: `N${n}`,
        group: "SPY",
        k,
        day,
        mom,
        fwd: { monthly: market + quarterShock + edge(mom) + noise(), quarterly: market + quarterShock + edge(mom) + noise() },
      };
    });
    byDay.set(k, rows);
  });
  return { byDay, calendar };
}

describe("composite evidence", () => {
  it("opens on a steady edge that also beats the index after costs", () => {
    const { byDay, calendar } = universe((rank) => (rank >= 0.9 ? 0.03 : 0), 0.002);
    const ev = compositeEvidence(compositeSamples(byDay, calendar, "momentum", 0.1, 1, "monthly", 20));
    expect(ev.t).toBeGreaterThan(2);
    expect(ev.early).toBeGreaterThan(0);
    expect(ev.late).toBeGreaterThan(0);
    expect(ev.net).toBeGreaterThan(0);
    expect(ev.open).toBe(true);
    expect(ev.turnover).toBeGreaterThan(0);
    expect(ev.turnover).toBeLessThan(0.5);
  });

  it("stays closed when the picks beat the ordinary day but trail the index after costs", () => {
    const { byDay, calendar } = universe((rank) => (rank >= 0.9 ? 0.01 : 0), -0.03);
    const ev = compositeEvidence(compositeSamples(byDay, calendar, "momentum", 0.1, 1, "monthly", 20));
    expect(ev.t).toBeGreaterThan(2);
    expect(ev.net).toBeLessThanOrEqual(0);
    expect(ev.open).toBe(false);
  });

  it("stays closed when the score tells you nothing", () => {
    const { byDay, calendar } = universe(() => 0, 0.004);
    for (const freq of ["monthly", "quarterly"] as const) {
      const ev = compositeEvidence(compositeSamples(byDay, calendar, "momentum", 0.2, freq === "monthly" ? 1 : 3, freq, 20));
      expect(ev.open).toBe(false);
    }
  });

  it("skips a market with too few rankable names", () => {
    const { byDay, calendar } = universe((rank) => (rank >= 0.9 ? 0.03 : 0), 0.002);
    const ev = compositeEvidence(compositeSamples(byDay, calendar, "momentum", 0.1, 1, "monthly", 100));
    expect(ev.n).toBe(0);
    expect(ev.open).toBe(false);
  });
});
