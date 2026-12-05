import { describe, expect, it } from "vitest";
import * as engine from "../../engine/src/index";
import {
  COST_SIDE,
  barsFromChart,
  coinVerdict,
  edgeStats,
  logCoins,
  quarterEdges,
  replayCoin,
  scoreCoinLive,
} from "../../../scripts/coin-lab.mjs";

type Bar = [string, number, number, number, number, number];

/** Daily bars from 2024-01-01; open = previous close. */
function daily(closes: number[], start = Date.UTC(2024, 0, 1)): Bar[] {
  return closes.map((c, k) => {
    const day = new Date(start + k * 86_400_000).toISOString().slice(0, 10);
    return [day, k === 0 ? c : closes[k - 1]!, c, c, c, 0];
  });
}

describe("coin lab replay", () => {
  it("counts coins against holding after costs: sitting out a halving doubles them", () => {
    // 100 → 50 → 100: out for the fall, back in for the rise.
    const bars = daily([100, 100, 50, 50, 100]);
    const wants = [false, null, true, null, null];
    const sim = replayCoin(bars, (i: number) => wants[i] ?? null, 0);
    // Sold at 100 (bar 1 open), bought at 50 (bar 3 open), two costs.
    expect(sim.coinsVsHold).toBeCloseTo(2 * (1 - COST_SIDE) ** 2, 9);
    expect(sim.trades).toBe(2);
  });

  it("acts at the next open, never on the close that decided", () => {
    const bars = daily([100, 200, 200]);
    const sim = replayCoin(bars, (i: number) => (i === 0 ? false : null), 0);
    // Out decided at the 100 close, sold at the next open (100), missing the jump to 200.
    expect(sim.coinsVsHold).toBeCloseTo(0.5 * (1 - COST_SIDE), 9);
  });

  it("scores whole quarters in log terms and counts level quarters apart", () => {
    const st = edgeStats([
      { quarter: "2023-Q1", edge: 0.1 },
      { quarter: "2023-Q2", edge: 0 },
      { quarter: "2024-Q1", edge: -0.05 },
    ]);
    expect([st.ahead, st.level, st.behind]).toEqual([1, 1, 1]);
    expect(st.holdoutEdge).toBeCloseTo(-0.05, 9);
    const bars = daily(Array.from({ length: 200 }, (_, k) => 100 + k), Date.UTC(2024, 0, 1));
    const sim = replayCoin(bars, () => null, 0);
    // Always in: every whole quarter is level.
    expect(quarterEdges(sim, "2024-Q1").every((q: { edge: number }) => Math.abs(q.edge) < 1e-12)).toBe(true);
  });
});

describe("the frozen coin record", () => {
  const bars = daily(Array.from({ length: 260 }, (_, k) => 100 + k));
  const barsBySymbol = { "BTC-GBP": bars };

  it("logs one decision per coin and rule per finished day, and not twice", () => {
    const now = new Date(`${bars.at(-1)![0]}T22:20:00Z`);
    const first = logCoins(engine, barsBySymbol, [], now);
    expect(first.map((e: { chapter: string }) => e.chapter)).toEqual(["BTC-GBP:sma200:v1", "BTC-GBP:wk20:v1"]);
    expect(first[1].prev).toBe(first[0].hash);
    expect(logCoins(engine, barsBySymbol, first, now)).toEqual([]);
  });

  it("fills a decision at the first open after it was logged, with no backfill", () => {
    const line = { date: bars[200]![0], loggedAt: `${bars[201]![0]}T22:20:00Z`, in: true };
    const live = scoreCoinLive(bars, [line]);
    expect(live?.since).toBe(bars[202]![0]);
    expect(live?.verdict).toMatch(/^Too early to judge/);
  });

  it("drops the still-trading day from Yahoo's bars", () => {
    const json = {
      chart: {
        result: [
          {
            timestamp: [Date.UTC(2026, 11, 1) / 1000, Date.UTC(2026, 11, 2) / 1000],
            indicators: { quote: [{ open: [1, 2], high: [1, 2], low: [1, 2], close: [1, 2], volume: [0, 0] }] },
          },
        ],
      },
    };
    expect(barsFromChart(json, "2026-12-02")?.map((b: Bar) => b[0])).toEqual(["2026-12-01"]);
    expect(coinVerdict(null)).toBe("Not started: no live record yet.");
  });
});
