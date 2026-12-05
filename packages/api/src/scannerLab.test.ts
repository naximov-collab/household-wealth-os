import { describe, expect, it } from "vitest";
import { chainedEntry, liveVerdict, logToday, scoreLive, verifyChain } from "../../../scripts/scanner-lab.mjs";
import { SCENARIOS, bufferedStep, chapterOf } from "../../../scripts/lab/scenarios.mjs";
import { replay, seededRandom } from "../../../scripts/lab/replay.mjs";

describe("the frozen record", () => {
  const a = chainedEntry({ date: "2026-12-01", chapter: "mom10@v1", holdings: [] }, null);
  const b = chainedEntry({ date: "2026-12-02", chapter: "mom10@v1", holdings: [] }, a);

  it("chains each line to the one before", () => {
    expect(verifyChain([a, b])).toEqual({ ok: true, lines: 2 });
  });

  it("notices an edited line", () => {
    const edited = { ...a, holdings: [{ symbol: "NVDA" }] };
    expect(verifyChain([edited, b]).ok).toBe(false);
  });

  it("notices a removed line", () => {
    expect(verifyChain([b]).ok).toBe(false);
  });
});

describe("scenarios", () => {
  it("each has an id, a version, a reason and rules, and ids are unique", () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SCENARIOS) {
      expect(s.version).toBeGreaterThan(0);
      expect(s.hypothesis.length).toBeGreaterThan(40);
      expect(s.rules.length).toBeGreaterThan(20);
      expect(chapterOf(s)).toBe(`${s.id}@v${s.version}`);
    }
  });

  it("keeps a member inside the keep line and fills from the order", () => {
    const momRank = new Map([["A", 25], ["B", 31], ["C", 1], ["D", 2]]);
    expect(bufferedStep(["A", "B"], ["C", "D"], momRank)).toEqual(["A", "C", "D"]);
  });

  it("sells a member that hits its exit and keeps it out while the rule holds", () => {
    const exit = SCENARIOS.find((s) => s.id === "exit-200day")!;
    const ranked = Array.from({ length: 30 }, (_, i) => ({ symbol: `S${i}`, market: "SPY", mom: 1, pct: 1, rank: i + 1 }));
    const ctx = {
      day: "2026-12-01",
      members: ["S0", "S1"],
      ranked,
      feature: () => null,
      newQuarter: false,
      random: () => 0,
      exitHit: (symbol: string, kind: string) => kind === "below200" && symbol === "S0",
    };
    const next = exit.decide(ctx);
    expect(next).not.toContain("S0");
    expect(next).toContain("S1");
    expect(next).toHaveLength(10);
  });

  it("draws the same random numbers from the same seed", () => {
    expect(seededRandom("2026-12-01:3")).toBe(seededRandom("2026-12-01:3"));
    expect(seededRandom("2026-12-01:3")).not.toBe(seededRandom("2026-12-01:4"));
  });
});

/** A small universe: 40 shares, S0 rises 1% a day, the rest are flat; ranking fixed. */
function tinyUniverse(T: number) {
  const days = Array.from({ length: T }, (_, t) => new Date(Date.UTC(2026, 0, 1 + t)).toISOString().slice(0, 10));
  const symbols = Array.from({ length: 40 }, (_, k) => `S${k}`);
  const names = new Map(
    symbols.map((s) => [
      s,
      {
        symbol: s,
        market: "SPY",
        ret: Float64Array.from({ length: T }, () => (s === "S0" ? 0.01 : 0)),
        idx: Int32Array.from({ length: T }, (_, t) => t),
        index: { tr: Float64Array.from({ length: T }, (_, t) => (s === "S0" ? 1.01 ** t : 1)), badUpTo: new Int32Array(T) },
        fires: [] as Array<{ t: number; id: string; side: string }>,
      },
    ]),
  );
  const ranked = symbols.map((symbol, i) => ({ symbol, market: "SPY", mom: 1 - i / 100, pct: 1, rank: i + 1 }));
  return {
    T,
    days,
    names,
    benchRet: { SPY: new Float64Array(T) },
    marketMean: { SPY: new Float64Array(T) },
    firstRanked: 0,
    rankedOn: () => ranked,
    fwd: () => null,
    benchFwd: () => null,
  };
}

describe("logging and scoring", () => {
  it("logs one chained line per scenario, once per day", () => {
    const u = tinyUniverse(300);
    const first = logToday(u, [], new Date("2026-12-01T06:00:00Z"));
    expect(first).toHaveLength(SCENARIOS.length);
    expect(verifyChain(first).ok).toBe(true);
    expect(first.find((e) => e.scenario === "mom10")!.holdings.map((h: { symbol: string }) => h.symbol)).toEqual(
      Array.from({ length: 10 }, (_, k) => `S${k}`),
    );
    expect(logToday(u, first)).toHaveLength(0);
  });

  it("scores a logged list on the prices after it, with the same replay as the backtest", () => {
    const u = tinyUniverse(300);
    const log = logToday({ ...u, T: 100 }, []);
    const score = scoreLive(u, log);
    const mom = score["mom10@v1"];
    expect(mom.since).toBe(u.days[99]);
    // S0 (one of ten) rises 1% a day from the trade onwards.
    expect(mom.total).toBeGreaterThan(0.1);
    expect(mom.vsMarket).toBeGreaterThan(0.1);
  });

  it("replays a decision at the next close", () => {
    const u = tinyUniverse(10);
    const sim = replay(u, (t) => (t === 2 ? ["S0"] : null), { from: 1, size: 1 });
    expect(sim.entries[0]).toMatchObject({ symbol: "S0", t: 3 });
  });
});

describe("verdicts", () => {
  it("says too early before two whole quarters", () => {
    expect(liveVerdict({ sessions: 40, wholeQuarters: 0 })).toMatch(/Too early/);
  });

  it("calls a long record that lost money a failure", () => {
    expect(liveVerdict({ sessions: 600, wholeQuarters: 8, netVsMarket: -0.05, netWins: 3, t: -1 })).toMatch(/Did not work/);
  });

  it("only calls it proven after the agreed quarters with a steady edge", () => {
    expect(liveVerdict({ sessions: 600, wholeQuarters: 8, netVsMarket: 0.3, netWins: 7, t: 2.4 })).toMatch(/Proven live/);
    expect(liveVerdict({ sessions: 300, wholeQuarters: 4, netVsMarket: 0.3, netWins: 4, t: 3 })).toMatch(/First read/);
  });
});
