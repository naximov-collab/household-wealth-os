import { describe, expect, it } from "vitest";
import {
  buildCandleShortlist,
  CANDLE_LIST_CAP,
  DEMO_CANDLE_SCAN,
  heldVerdict,
  stampWeeklyTechnical,
} from "./scoutCandle";
import type { ScoutCandleScan } from "./scoutCandleTypes";

describe("weekly scan shortlist", () => {
  const names = new Map([
    ["TSLA", "Tesla"],
    ["MELI", "MercadoLibre"],
    ["AVGO", "Broadcom"],
  ]);

  it("leads with holdings that change the position, then the strongest new turns", () => {
    const list = buildCandleShortlist({
      scan: DEMO_CANDLE_SCAN,
      heldSymbols: ["TSLA", "ASML", "ADBE", "ULVR.L", "TSLA"],
      names,
    });
    expect(list?.rows.map((row) => [row.symbol, row.action, row.label])).toEqual([
      ["TSLA", "add", "Room to add"],
      ["ASML", "wait", "Wait to rebuy"],
      ["ULVR.L", "exit", "Exit"],
      ["ADBE", "weak", "Trend broken"],
      ["CRWD", "new", "Flag"],
      ["NFLX", "new", "Divergence"],
      ["MELI", "new", "New"],
      ["AVGO", "new", "New"],
    ]);
    expect(list?.rows[0]?.name).toBe("Tesla");
    expect(list?.rows[0]?.sentence).toMatch(/under the multi-year high/);
    expect(list?.rows[1]?.label).toBe("Wait to rebuy");
  });

  it("leaves a quiet holding off the list and skips outsider cautions", () => {
    const scan: ScoutCandleScan = {
      ...DEMO_CANDLE_SCAN,
      rows: [
        ...DEMO_CANDLE_SCAN.rows,
        {
          symbol: "MSFT",
          kind: "quiet",
          weeklyRsi: 48,
          eightWeekReturn: 0.01,
          belowHigh3y: 0.2,
          above40w: true,
        },
      ],
    };
    const list = buildCandleShortlist({
      scan,
      heldSymbols: ["MSFT", "TSLA"],
      names,
    });
    expect(list?.rows.map((row) => row.symbol)).toEqual(["TSLA", "CRWD", "NFLX", "MELI", "AVGO"]);
    expect(list?.rows.some((row) => row.symbol === "SHOP")).toBe(false);
    expect(list?.rows.some((row) => row.symbol === "ARM")).toBe(false);
    expect(list?.rows.some((row) => row.symbol === "AXON")).toBe(false);
  });

  it("stops at twenty and ranks a stronger turn above a smaller one", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      symbol: `N${String(i).padStart(2, "0")}`,
      kind: "turned" as const,
      weeklyRsi: 55,
      eightWeekReturn: (i + 1) / 100,
      belowHigh3y: 0.2,
      above40w: false,
    }));
    const list = buildCandleShortlist({
      scan: { asOf: "2026-10-06", scanned: 30, rows },
      heldSymbols: ["N00"],
      names,
    });
    expect(list?.rows).toHaveLength(CANDLE_LIST_CAP);
    expect(list?.rows[0]?.symbol).toBe("N00");
    expect(list?.rows[0]?.action).toBe("add");
    expect(list?.rows[1]?.symbol).toBe("N29");
    expect(list?.rows.at(-1)?.symbol).toBe("N11");
  });

  it("ranks a published signal score ahead of the plain turn product", () => {
    const scan: ScoutCandleScan = {
      asOf: "2026-10-06",
      scanned: 4,
      rows: [
        {
          symbol: "WIDE",
          kind: "turned",
          weeklyRsi: 55,
          eightWeekReturn: 0.5,
          belowHigh3y: 0.5,
          above40w: false,
          signalScore: 0.04,
        },
        {
          symbol: "CLEAN",
          kind: "turned",
          weeklyRsi: 50,
          eightWeekReturn: 0.05,
          belowHigh3y: 0.2,
          above40w: false,
          signalScore: 0.2,
        },
        {
          symbol: "HOOK",
          kind: "divergence",
          weeklyRsi: 31,
          eightWeekReturn: -0.04,
          belowHigh3y: 0.3,
          above40w: false,
          signalScore: 0.11,
          signalMask: 3,
        },
      ],
    };
    const list = buildCandleShortlist({
      scan,
      heldSymbols: ["HOOK"],
      names,
    });
    expect(list?.rows.map((row) => [row.symbol, row.label])).toEqual([
      ["HOOK", "Two signals"],
      ["CLEAN", "New"],
      ["WIDE", "New"],
    ]);
    expect(list?.rows[0]?.sentence).toMatch(/higher low/);
    expect(list?.rows[0]?.sentence).toMatch(/tight flag/);
  });

  it("shows an exit only for a holding, and keeps that name off the new list", () => {
    const scan: ScoutCandleScan = {
      ...DEMO_CANDLE_SCAN,
      rows: [
        ...DEMO_CANDLE_SCAN.rows,
        {
          symbol: "ORCL",
          kind: "distribution",
          weeklyRsi: 64,
          eightWeekReturn: 0.05,
          belowHigh3y: 0.02,
          above40w: true,
          signalScore: 0.12,
        },
      ],
    };
    const list = buildCandleShortlist({
      scan,
      heldSymbols: ["ULVR.L"],
      names,
    });
    expect(list?.rows[0]?.symbol).toBe("ULVR.L");
    expect(list?.rows[0]?.action).toBe("exit");
    expect(list?.rows[0]?.sentence).toMatch(/more than once/);
    expect(list?.rows.some((row) => row.symbol === "ORCL")).toBe(false);
    expect(list?.rows.some((row) => row.action === "new")).toBe(true);
  });

  it("does not phrase the list as an order", () => {
    const list = buildCandleShortlist({
      scan: DEMO_CANDLE_SCAN,
      heldSymbols: ["TSLA", "ASML", "ADBE", "ULVR.L"],
      names,
    });
    const text = (list?.rows ?? []).map((row) => `${row.label} ${row.sentence}`).join(" ");
    expect(text).not.toMatch(/\b(buy|sell now)\b/i);
    expect(text).toMatch(/Not an instruction to sell/);
  });

  it("returns nothing until a scan exists", () => {
    expect(buildCandleShortlist({ scan: null, heldSymbols: ["TSLA"], names })).toBeNull();
  });

  it("stamps only constructive weekly reads onto the fit", () => {
    const stamped = stampWeeklyTechnical(
      [{ symbol: "TSLA" }, { symbol: "ASML" }, { symbol: "ULVR.L" }, { symbol: "CRWD" }],
      DEMO_CANDLE_SCAN.rows,
    );
    expect(stamped.find((row) => row.symbol === "TSLA")?.weeklyTechnical?.kind).toBe("turned");
    expect(stamped.find((row) => row.symbol === "CRWD")?.weeklyTechnical?.kind).toBe("flag");
    expect(stamped.find((row) => row.symbol === "ASML")?.weeklyTechnical).toBeUndefined();
    expect(stamped.find((row) => row.symbol === "ULVR.L")?.weeklyTechnical).toBeUndefined();
  });
});

describe("weekly verdicts with published evidence", () => {
  const scan: ScoutCandleScan = {
    asOf: "2026-11-23",
    scanned: 3,
    rows: [
      { symbol: "COIN", kind: "broken", weeklyRsi: 32, eightWeekReturn: -0.4, belowHigh3y: 0.75, above40w: false },
      { symbol: "TSLA", kind: "rebound", weeklyRsi: 71, eightWeekReturn: 0.2, belowHigh3y: 0.3, above40w: true },
    ],
    evidence: {
      broken: { open: false, n: 2461, mean: -0.0198, t: -1.28, quarters: 35, from: "2017-Q4" },
      rebound: { open: true, n: 76, mean: 0.0962, t: 2.11, quarters: 12, from: "2019-Q4" },
    },
  };

  it("shows an unproven verdict as something to watch, with what history says", () => {
    const list = buildCandleShortlist({ scan, heldSymbols: ["COIN", "TSLA"], names: new Map() });
    const coin = list?.rows.find((r) => r.symbol === "COIN");
    expect(coin?.unproven).toBe(true);
    expect(coin?.label).toBe("Watch: trend broken");
    expect(coin?.sentence).toContain("Not statistically proven to work: since 2017, shares did 2.0% worse than the market on average over the next 26 weeks (2,461 past cases).");
  });

  it("keeps a verdict history backs, and says so", () => {
    const list = buildCandleShortlist({ scan, heldSymbols: ["COIN", "TSLA"], names: new Map() });
    const tsla = list?.rows.find((r) => r.symbol === "TSLA");
    expect(tsla?.unproven).toBeUndefined();
    expect(tsla?.label).toBe("Room to add");
    expect(tsla?.sentence).toContain("Proven to work: since 2019, shares did 9.6% better than the market");
  });

  it("is unchanged when no evidence is published", () => {
    const list = buildCandleShortlist({
      scan: { ...scan, evidence: undefined },
      heldSymbols: ["COIN"],
      names: new Map(),
    });
    expect(list?.rows[0]?.label).toBe("Trend broken");
  });
});

describe("recent listings on the weekly card", () => {
  it("always lists a short-history holding with an early read and its caveat", () => {
    const scan: ScoutCandleScan = {
      asOf: "2026-11-26",
      scanned: 2,
      rows: [
        {
          symbol: "SPCX",
          kind: "quiet",
          weeklyRsi: 41,
          eightWeekReturn: -0.161,
          belowHigh3y: 0.435,
          above40w: false,
          shortHistoryWeeks: 25,
        },
      ],
      evidence: { quiet: { open: false, n: 9000, mean: 0, t: 0, quarters: 35, from: "2017-Q4" } },
    };
    const list = buildCandleShortlist({ scan, heldSymbols: ["SPCX"], names: new Map([["SPCX", "SpaceX"]]) });
    const row = list?.rows[0];
    expect(row?.symbol).toBe("SPCX");
    expect(row?.label).toBe("Early read: hold, wait to add");
    expect(row?.sentence).toContain("Early read on 25 weeks since listing");
    expect(row?.unproven).toBe(true);
    expect(row?.evidence).toBeUndefined();
  });
});

describe("held verdict outside Scout (Crypto page)", () => {
  const weak = { open: false, n: 2643, mean: -0.0243, t: -1.64, quarters: 35, from: "2017-Q4" };
  const backed = { open: true, n: 76, mean: 0.0962, t: 2.11, quarters: 12, from: "2019-Q4" };

  it("returns nothing for a plain hold", () => {
    expect(heldVerdict({ kind: "quiet" }, weak)).toBeNull();
  });

  it("keeps the action when no backtest has been published", () => {
    const v = heldVerdict({ kind: "turned" }, undefined);
    expect(v).toMatchObject({ action: "add", label: "Room to add", unproven: false });
  });

  it("shows a verdict history does not back as a watch item, like Scout", () => {
    const v = heldVerdict({ kind: "broken" }, weak);
    expect(v?.label).toBe("Watch: trend broken");
    expect(v?.unproven).toBe(true);
    expect(v?.sentence).toContain("Not statistically proven to work");
  });

  it("keeps a backed verdict and uses Scout's flag wording", () => {
    const v = heldVerdict({ kind: "flag" }, backed);
    expect(v).toMatchObject({ action: "add", label: "Flag", unproven: false });
    expect(v?.sentence).toContain("did 9.6% better than the market");
  });

  it("matches the label Scout's list gives the same held name", () => {
    const scan: ScoutCandleScan = {
      asOf: "2026-11-25",
      scanned: 1,
      rows: [{ symbol: "BTC-GBP", kind: "broken", weeklyRsi: 30, eightWeekReturn: -0.2, belowHigh3y: 0.5, above40w: false }],
      evidence: { broken: weak },
    };
    const list = buildCandleShortlist({ scan, heldSymbols: ["BTC-GBP"], names: new Map() });
    const v = heldVerdict({ kind: "broken" }, scan.evidence?.broken);
    expect(list?.rows[0]?.label).toBe(v?.label);
    expect(list?.rows[0]?.sentence).toBe(v?.sentence);
  });
});
