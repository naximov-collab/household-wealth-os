import { describe, expect, it } from "vitest";
import {
  calibrate,
  eventEvidence,
  listEvidence,
  listProven,
  quarterKey,
  seriesStats,
  simulateList,
} from "../../../scripts/scout-scanner-backtest.mjs";
import { hlTradeCost, totalReturn } from "../../../scripts/lib/backtest-stats.mjs";
import { SCANNER_RULES, convictionScore, stepList } from "../../engine/src/marketRank";

describe("HL costs at a £5,000 ticket", () => {
  it("charges FX both ways on US shares and stamp duty on UK buys", () => {
    expect(hlTradeCost("AAPL", "buy")).toBeCloseTo(11.95 / 5000 + 0.01 + 0.0005, 9);
    expect(hlTradeCost("TSCO.L", "buy")).toBeCloseTo(11.95 / 5000 + 0.005 + 0.001, 9);
    expect(hlTradeCost("TSCO.L", "sell")).toBeCloseTo(11.95 / 5000 + 0.001, 9);
  });
});

describe("dividend records", () => {
  it("ignores a dividend larger than a quarter of the price", () => {
    const bars = [
      ["2020-01-02", 1, 1, 1, 1, 0],
      ["2020-01-03", 1, 1, 1, 1, 0],
    ] as Array<[string, number, number, number, number, number]>;
    expect(totalReturn(bars, [{ date: "2020-01-03", amount: 75 }], 0, 1)).toBe(0);
    expect(totalReturn(bars, [{ date: "2020-01-03", amount: 0.02 }], 0, 1)).toBeCloseTo(0.02, 9);
  });
});

describe("quarters", () => {
  it("labels calendar quarters, and shifted ones for a start offset", () => {
    expect(quarterKey("2024-02-15")).toBe("2024-Q1");
    expect(quarterKey("2024-04-01")).toBe("2024-Q2");
    expect(quarterKey("2024-01-15", 1)).toBe("2023-Q4+1");
    expect(quarterKey("2024-02-15", 1)).toBe("2024-Q1+1");
  });

  it("takes a t across non-overlapping quarterly values, with halves and wins", () => {
    const s = seriesStats([0.02, 0.03, 0.01, 0.04]);
    expect(s.n).toBe(4);
    expect(s.mean).toBeCloseTo(0.025, 9);
    expect(s.early).toBeCloseTo(0.025, 9);
    expect(s.wins).toBe(4);
    expect(s.t).toBeGreaterThan(3);
  });
});

/** A tiny universe: `winner` rises 1% a day, the rest are flat. */
function tinyUniverse(T: number, winner: string, others: string[]) {
  const days = Array.from({ length: T }, (_, t) => new Date(Date.UTC(2023, 0, 2 + t)).toISOString().slice(0, 10));
  const names = new Map<string, { market: string; ret: Float64Array }>();
  for (const s of [winner, ...others]) {
    names.set(s, { market: "SPY", ret: Float64Array.from({ length: T }, () => (s === winner ? 0.01 : 0)) });
  }
  const ranking = [winner, ...others].map((symbol, i) => ({ symbol, market: "SPY", mom: 1, pct: 1, rank: i + 1 }));
  return {
    T,
    days,
    names,
    benchRet: { SPY: new Float64Array(T) },
    marketMean: { SPY: new Float64Array(T) },
    firstRanked: 0,
    rankedOn: () => ranking,
  };
}

describe("the list replay", () => {
  const engine = { SCANNER_RULES, stepList };
  it("trades a decision at the next close, charges costs, and scores whole quarters", () => {
    const u = tinyUniverse(400, "WIN", Array.from({ length: 12 }, (_, k) => `F${k}`));
    const sim = simulateList(u, engine, { mode: "buffered", offset: 0, ticket: 5000 });
    expect(sim.trades).toBe(10);
    expect(sim.quarters.length).toBeGreaterThan(1);
    // One of ten slots rises 1% a day: the list beats the flat average.
    expect(sim.quarters.every((q: { port: number; avg: number }) => q.port > q.avg)).toBe(true);
    const ev = listEvidence(sim, "2023-07-01");
    expect(ev.edge).toBeGreaterThan(0);
    expect(ev.holdoutQuarters).toBeGreaterThan(0);
  });

  it("only calls a list proven when the median, the trimmed mean, the holdout and costs all agree", () => {
    const base = {
      t: 2.5,
      early: 0.01,
      late: 0.02,
      holdoutEdge: 0.01,
      net: 0.01,
      medianEdge: 0.01,
      edgeWithoutBest3: 0.01,
    };
    expect(listProven(base)).toBe(true);
    expect(listProven({ ...base, medianEdge: -0.01 })).toBe(false);
    expect(listProven({ ...base, holdoutEdge: -0.01 })).toBe(false);
    expect(listProven({ ...base, net: -0.001 })).toBe(false);
  });
});

describe("event evidence", () => {
  const quarters = Array.from({ length: 12 }, (_, q) => `${2018 + Math.floor(q / 4)}-Q${(q % 4) + 1}`);
  const samples = (x: number, cost = 0.01) =>
    quarters.flatMap((cohort, q) =>
      Array.from({ length: 5 }, (_, k) => ({
        cohort,
        x: x + (k - 2) * 0.001 + q * 0.0001,
        cost,
        day: `${cohort.slice(0, 4)}-0${(q % 4) * 3 + 1 > 9 ? 9 : (q % 4) * 3 + 1}-15`,
      })),
    );

  it("opens a sell only when the shortfall beats the cost of selling", () => {
    expect(eventEvidence(samples(-0.03), "below", "2020-01-01").open).toBe(true);
    expect(eventEvidence(samples(-0.005), "below", "2020-01-01").open).toBe(false);
  });

  it("needs the holdout to point the same way", () => {
    const s = samples(0.03).map((x) => (x.day >= "2020-01-01" ? { ...x, x: -0.02 } : x));
    expect(eventEvidence(s, "above", "2020-01-01").open).toBe(false);
  });
});

describe("conviction calibration", () => {
  it("scores development cases and reports the holdout separately", () => {
    const cases = [
      ...Array.from({ length: 300 }, (_, k) => ({ key: "a", day: "2020-01-01", hit: k < 180 })),
      ...Array.from({ length: 100 }, (_, k) => ({ key: "a", day: "2025-01-01", hit: k < 55 })),
    ];
    const table = calibrate(cases, (c: { key: string }) => c.key, convictionScore, "2024-01-01");
    expect(table.a!.cases).toBe(300);
    expect(table.a!.score).toBe(convictionScore(180, 300));
    expect(table.a!.holdoutRate).toBe(55);
  });
});
