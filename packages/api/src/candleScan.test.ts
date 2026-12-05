import { describe, expect, it } from "vitest";
import { expandCoinLab, expandScannerRank, expandScoutCandle } from "./candleScan";
import {
  chooseCandleRows,
  compactCandleRow,
  compactDailyEvidence,
  compactDivergenceRow,
  compactSwingEvidence,
  packCandle,
} from "../../../scripts/lib/scout-candle.mjs";

describe("weekly scan column", () => {
  it("expands short tuples and drops junk", () => {
    const scan = expandScoutCandle({
      asOf: "2026-10-06",
      scanned: 40,
      rows: [
        ["tsla", "t", 52, 0.112, 0.237, 0],
        ["NOPE", "z", 1, 1, 1, 1],
        ["TSLA", "t", 1, 0, 0, 1],
        ["ARM", "s", 76, 0.18, 0.03, 1],
        ["NFLX", "d", 32, -0.06, 0.28, 0, 0.06, 1],
        ["CRWD", "f", 58, 0.04, 0.16, 1, 0.09, 2],
      ],
    });
    expect(scan?.scanned).toBe(40);
    expect(scan?.rows).toEqual([
      {
        symbol: "TSLA",
        kind: "turned",
        weeklyRsi: 52,
        eightWeekReturn: 0.112,
        belowHigh3y: 0.237,
        above40w: false,
      },
      {
        symbol: "ARM",
        kind: "stretched",
        weeklyRsi: 76,
        eightWeekReturn: 0.18,
        belowHigh3y: 0.03,
        above40w: true,
      },
      {
        symbol: "NFLX",
        kind: "divergence",
        weeklyRsi: 32,
        eightWeekReturn: -0.06,
        belowHigh3y: 0.28,
        above40w: false,
        signalScore: 0.06,
        signalMask: 1,
      },
      {
        symbol: "CRWD",
        kind: "flag",
        weeklyRsi: 58,
        eightWeekReturn: 0.04,
        belowHigh3y: 0.16,
        above40w: true,
        signalScore: 0.09,
        signalMask: 2,
      },
    ]);
    expect(expandScoutCandle({ rows: [] })).toBeNull();
    expect(expandScoutCandle(null)).toBeNull();
  });

  it("keeps holdings and the reads Scout shows, and drops a quiet outsider", () => {
    const quiet = compactCandleRow("QUIET", {
      kind: "quiet",
      weeklyRsi: 50,
      eightWeekReturn: 0.01,
      belowHigh3y: 0.2,
      above40w: true,
    });
    const heldQuiet = compactCandleRow("HLD", {
      kind: "quiet",
      weeklyRsi: 48,
      eightWeekReturn: 0,
      belowHigh3y: 0.1,
      above40w: true,
    });
    const turned = compactCandleRow("TSLA", {
      kind: "turned",
      weeklyRsi: 51.7,
      eightWeekReturn: 0.1124,
      belowHigh3y: 0.2372,
      above40w: false,
    });
    expect(turned?.[2]).toBe(52);
    expect(turned?.[3]).toBe(0.112);
    const chosen = chooseCandleRows([quiet, heldQuiet, turned], ["HLD"]);
    expect(chosen.must.map((row) => row[0])).toEqual(["HLD", "TSLA"]);
    expect(chosen.rest.map((row) => row[0])).toEqual(["QUIET"]);
    const packed = packCandle({
      asOf: "2026-10-06",
      scanned: 3,
      rows: [quiet, heldQuiet, turned].filter(Boolean),
      heldSymbols: ["HLD"],
    });
    expect(packed.sql).toContain("UPDATE scout_tape_scores SET candle");
    expect(packed.sql).not.toContain("brief");
    expect(packed.payload.rows.map((row) => row[0])).toEqual(["HLD", "TSLA"]);
    expect(turned?.[6]).toBeNull();
    expect(turned?.[7]).toBe(0);
  });

  it("keeps an outsider flag and trims a column that would exceed 100KB", () => {
    const flag = compactCandleRow("CRWD", {
      kind: "flag",
      weeklyRsi: 58,
      eightWeekReturn: 0.04,
      belowHigh3y: 0.16,
      above40w: true,
      signalScore: 0.0914,
      signals: ["flag"],
    });
    expect(flag?.[1]).toBe("f");
    expect(flag?.[6]).toBe(0.091);
    expect(flag?.[7]).toBe(2);
    const many = Array.from({ length: 8000 }, (_, i) =>
      compactCandleRow(`F${String(i).padStart(4, "0")}`, {
        kind: "flag",
        weeklyRsi: 55,
        eightWeekReturn: 0.03,
        belowHigh3y: 0.2,
        above40w: true,
        signalScore: i / 1000,
        signals: ["flag"],
      }),
    );
    const packed = packCandle({
      asOf: "2026-10-06",
      scanned: many.length,
      rows: many.filter(Boolean),
      heldSymbols: [],
    });
    expect(packed.sql).toBeTruthy();
    expect(Buffer.byteLength(packed.sql)).toBeLessThanOrEqual(100_000);
    expect(packed.payload.rows.some((row) => row[0] === "F7999")).toBe(true);
    expect(packed.payload.rows.some((row) => row[0] === "F0000")).toBe(false);
    expect(packed.payload.rows.length).toBeLessThan(8000);
    const chosen = chooseCandleRows([flag], []);
    expect(chosen.must.map((row) => row[0])).toEqual(["CRWD"]);
    const exit = compactCandleRow("AAPL", {
      kind: "distribution",
      weeklyRsi: 62,
      eightWeekReturn: 0.04,
      belowHigh3y: 0.03,
      above40w: true,
      signalScore: 0.09,
      signals: ["bearish"],
    });
    expect(exit?.[1]).toBe("x");
    const chosenExit = chooseCandleRows([exit], []);
    expect(chosenExit.must).toEqual([]);
    expect(chosenExit.rest.map((row) => row[0])).toEqual(["AAPL"]);
    const heldExit = chooseCandleRows([exit], ["AAPL"]);
    expect(heldExit.must.map((row) => row[0])).toEqual(["AAPL"]);
    const expanded = expandScoutCandle({ asOf: "2026-10-07", scanned: 1, rows: [exit] });
    expect(expanded?.rows[0]?.kind).toBe("distribution");
  });

  it("carries daily RSI divergences and their evidence through the column", () => {
    const intel = compactDivergenceRow(
      "intc",
      {
        side: "bullish",
        sessionsAgo: 0,
        first: { day: "2026-11-05", rsi: 20.59, price: 51.51 },
        second: { day: "2026-11-25", rsi: 28.03, price: 49.16 },
      },
      0.09,
    );
    const evidence = compactDailyEvidence(
      {
        asOf: "2026-11-27T12:00:00Z",
        daily: {
          bullish: { open: false, n: 12399, mean: 0.0025, t: 0.98, cohorts: 40, from: "2017-Q1", excess: 0.0051, net: -0.0084, anyDay: 0.0026 },
        },
      },
      Date.parse("2026-11-28T00:00:00Z"),
    );
    const packed = packCandle({
      asOf: "2026-11-26",
      scanned: 10,
      rows: [["TSLA", "q", 50, 0, 0.1, 1]],
      heldSymbols: ["TSLA"],
      evidence: null,
      daily: { rows: [intel, ["X", "z", 0]], evidence },
    });
    const scan = expandScoutCandle(packed.payload);
    expect(scan?.daily).toEqual([
      {
        symbol: "INTC",
        side: "bullish",
        sessionsAgo: 0,
        firstRsi: 21,
        secondRsi: 28,
        firstPrice: 51.51,
        secondPrice: 49.16,
        firstDay: "2026-11-05",
        secondDay: "2026-11-25",
        signalScore: 0.09,
      },
    ]);
    expect(scan?.dailyEvidence?.bullish).toMatchObject({ open: false, n: 12399, edge: 0.0025, net: -0.0084, anyDay: 0.0026 });
    expect(compactDailyEvidence({ asOf: "2026-11-01T00:00:00Z", daily: {} }, Date.parse("2026-11-28T00:00:00Z"))).toBeNull();
  });

  it("carries the swing-trim evidence for holdings only", () => {
    const sw = compactSwingEvidence(
      {
        asOf: "2026-11-27T12:00:00Z",
        rules: { "70/50/60": { open: false, n: 24922, mean: -0.0061, t: -2.01, cohorts: 41, from: "2016-Q4", win: 0.5343 }, junk: {} },
        byName: { TSLA: { "70/50/60": [20, -0.0862, 0.35] }, NVDA: { "70/50/60": [9, 0.01, 0.6] } },
      },
      ["tsla"],
      Date.parse("2026-11-28T00:00:00Z"),
    );
    const packed = packCandle({
      asOf: "2026-11-26",
      scanned: 10,
      rows: [["TSLA", "q", 50, 0, 0.1, 1]],
      heldSymbols: ["TSLA"],
      evidence: null,
      daily: { rows: [], evidence: null, swing: sw },
    });
    const scan = expandScoutCandle(packed.payload);
    expect(scan?.swing?.rules["70/50/60"]).toEqual({ open: false, n: 24922, mean: -0.0061, t: -2.01, quarters: 41, from: "2016-Q4", win: 0.534 });
    expect(scan?.swing?.byName).toEqual({ TSLA: { "70/50/60": { n: 20, mean: -0.0862, win: 0.35 } } });
  });

  it("expands daily-signal evidence and drops junk ids", () => {
    const scan = expandScoutCandle({
      rows: [["TSLA", "q", 50, 0.01, 0.2, 1]],
      dse: {
        "golden-cross": [0, 397, -0.0082, -1.84, 35, "2017-Q4", -0.0084, -0.0219, 0.0018],
        "BAD ID!": [1, 1, 1, 1, 1, "x", 1, 1, 1],
        hammer: "junk",
      },
    });
    expect(scan?.dailySignals).toEqual({
      "golden-cross": { open: false, n: 397, edge: -0.0082, t: -1.84, quarters: 35, from: "2017-Q4", excess: -0.0084, net: -0.0219, anyDay: 0.0018 },
    });
  });
});

describe("scanner lab in the scan", () => {
  it("expands scenarios with curves and drops junk", () => {
    const scan = expandScoutCandle({
      rows: [["TSLA", "q", 50, 0.01, 0.2, 1]],
      lab: {
        asOf: "2026-11-30T06:00:00Z",
        rule: "After 8 quarters…",
        scenarios: [
          {
            id: "mom10",
            version: 1,
            name: "Momentum top 10",
            hypothesis: "h",
            rules: "r",
            control: false,
            backtest: { from: "2018-Q1", quarters: 35, edge: 0.086, net: 0.069, netWins: 19, proven: true, curve: [["2018-01-31", 0.01], ["bad", 1]] },
            live: { since: "2026-11-25", sessions: 3, verdict: "Too early", holdings: ["NVDA"], curve: [["2026-11-26", 0.002]] },
            notes: [{ at: "2026-11-30", text: "note" }],
          },
          { id: "Bad Id!", name: "x" },
        ],
      },
    });
    expect(scan?.lab?.scenarios).toHaveLength(1);
    const s = scan!.lab!.scenarios[0]!;
    expect(s.backtest?.curve).toEqual([["2018-01-31", 0.01]]);
    expect(s.live?.holdings).toEqual(["NVDA"]);
    expect(s.backtest?.proven).toBe(true);
  });
});

describe("market scanner ranking (rk)", () => {
  it("expands today's ranking, the list's backtest and the conviction table, dropping junk", () => {
    const rank = expandScannerRank({
      d: "2026-11-27",
      n: 494,
      ev: [1, 0.0842, 0.0449, 24, 35, 0.1983, 0.0677],
      cv: { "top1/v2/dip": [99, 0.056, 0.2, 0.43, 128, 0.04], "bad key": [1, 1, 1, 1, 1] },
      xr: [-0.0052, -0.85, 1682, 0],
      r: [
        ["SNDK", 1, 3.2, 0.45, 0.9, 0.12, "top1/v2/dip"],
        ["TSLA", 372, -0.025, 0.071, 0.525, 0.224, null],
        ["", 2],
        ["SNDK", 3],
      ],
    });
    expect(rank?.pool).toBe(494);
    expect(rank?.list).toEqual({ proven: true, edge: 0.0842, median: 0.0449, quartersAhead: 24, quarters: 35, holdoutEdge: 0.1983, net: 0.0677 });
    expect(Object.keys(rank?.conviction ?? {})).toEqual(["top1/v2/dip"]);
    expect(rank?.conviction["top1/v2/dip"]).toEqual({ score: 99, expected: 0.056, bigWin: 0.2, loss: 0.43, cases: 128, crash: 0.04 });
    expect(rank?.rankExit).toEqual({ mean: -0.0052, t: -0.85, cases: 1682, proven: false });
    expect(rank?.rows.map((r) => r.symbol)).toEqual(["SNDK", "TSLA"]);
    expect(rank?.rows[0]).toMatchObject({ rank: 1, situation: "top1/v2/dip" });
    expect(expandScannerRank({ d: "nope", n: 1, r: [] })).toBeNull();
  });
});

describe("coin lab (cl)", () => {
  const rule = (id: string) => ({
    id,
    name: id === "sma200" ? "200-day average" : "20-week average",
    rules: "Out below the line, back in above.",
    now: { in: false, since: "2026-11-12", average: 53411.6, close: 45813.8 },
    backtest: { from: "2015-04-04", years: 11.7, coinsVsHold: 0.72, quarters: 45, ahead: 9, level: 15, behind: 21, t: -0.38, proven: false, curve: [["2015-04-04", 0], ["bad", 1]] },
    live: { since: "2026-12-03", sessions: 0, coinsVsHold: null, wholeQuarters: 0, verdict: "Not started: no live record yet.", curve: [] },
  });

  it("expands each coin's rules, state, backtest and live record", () => {
    const lab = expandCoinLab({ asOf: "2026-12-02T22:30:00Z", cost: 0.0075, frozen: "2026-12-01", note: "n", coins: [{ symbol: "BTC-GBP", name: "Bitcoin", rules: [rule("sma200"), rule("wk20")] }] })!;
    expect(lab.coins[0]!.rules.map((r) => r.id)).toEqual(["sma200", "wk20"]);
    expect(lab.coins[0]!.rules[0]!.now).toEqual({ in: false, since: "2026-11-12", average: 53411.6, close: 45813.8 });
    expect(lab.coins[0]!.rules[0]!.backtest?.curve).toEqual([["2015-04-04", 0]]);
    expect(lab.cost).toBe(0.0075);
  });

  it("drops junk coins and unknown rules", () => {
    expect(expandCoinLab({ coins: [{ symbol: "<script>", rules: [rule("sma200")] }] })).toBeNull();
    expect(expandCoinLab({ coins: [{ symbol: "ETH-GBP", rules: [{ ...rule("sma200"), id: "peak" }] }] })).toBeNull();
    expect(expandCoinLab("nope")).toBeNull();
  });
});
