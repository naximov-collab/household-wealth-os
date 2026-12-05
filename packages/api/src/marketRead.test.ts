import { describe, expect, it } from "vitest";
import {
  REGISTRY_SQL,
  SCOUT_SQL,
  cleanSymbol,
  decodeBars,
  decodeBrief,
  decodeCandle,
  decodeOverlay,
  pageJson,
  symbolSql,
} from "../../../scripts/lib/market-read.mjs";

const names = new Map([["OCDO.L", "Ocado Group"]]);

describe("market-read", () => {
  it("decodes the weekly scan with verdict names and held flags", () => {
    const scan = decodeCandle(
      JSON.stringify({ asOf: "2026-11-19", scanned: 1136, rows: [["OCDO.L", "b", 40, -0.075, 0.365, 0, 0, 3]] }),
      names,
      new Set(["OCDO.L"]),
    );
    expect(scan?.rows[0]).toMatchObject({
      symbol: "OCDO.L",
      name: "Ocado Group",
      held: true,
      kind: "broken",
      weeklyRsi: 40,
      above40Week: false,
      signals: ["divergence", "flag"],
    });
  });

  it("expands the brief's short keys", () => {
    const b = decodeBrief({
      asOf: "x",
      gates: { i: false, g: true, r: true, x: false },
      held: [{ s: "ASML", role: "r", sl: "g", y: 0.0069, band: "r", px: 1356.2, cheap: 887, trend: 0, high: 1 }],
    });
    expect(b?.gates).toEqual({ income: false, growth: true, rebuy: true, exit: false });
    expect(b?.held[0]).toMatchObject({ symbol: "ASML", role: "rich", sleeve: "growth", valuationBand: "rich", trendUp: false, nearHigh: true });
  });

  it("names tape-score keys and sorts best score first", () => {
    const o = decodeOverlay({
      asOf: "a",
      items: { A: { r: 40, d: 0.1, m: 0.2, c: 10 }, B: { r: 30, s: 2.5, f: "2026-11-10", b: 2, q: 3 } },
    });
    expect(o.rows.map((r) => r.symbol)).toEqual(["B", "A"]);
    expect(o.rows[0].insiderBuy).toEqual({ filed: "2026-11-10", buyers: 2, purchases: 3 });
    expect(o.rows[1]).toMatchObject({ rsi: 40, drawdownFromHigh: 0.1, momentum6m: 0.2, lastClose: 10 });
  });

  it("returns the last sessions of the daily tape", () => {
    const bars = JSON.stringify([
      ["2026-11-17", 1, 2, 0.5, 1.5, 100],
      ["2026-11-18", 1.5, 2, 1, 1.75, 200],
    ]);
    expect(decodeBars(bars, 1)).toEqual([{ day: "2026-11-18", open: 1.5, high: 2, low: 1, close: 1.75, volume: 200 }]);
  });

  it("only puts validated tickers into its fixed statements", () => {
    expect(() => cleanSymbol("x' OR 1=1")).toThrow();
    expect(() => cleanSymbol("TSLA;DROP")).toThrow();
    expect(symbolSql("ocdo.l").bars).toBe("SELECT series, currency, updated_at FROM bars WHERE symbol = 'OCDO.L'");
    for (const sql of [SCOUT_SQL, ...Object.values(REGISTRY_SQL), ...Object.values(symbolSql("BTC-GBP"))]) {
      expect(sql).toMatch(/^SELECT /);
    }
  });

  it("filters reference data to one ticker and pages it", () => {
    const p = pageJson([{ symbol: "A" }, { symbol: "OCDO.L" }], { symbol: "OCDO.L" });
    expect(JSON.parse(p.text)).toEqual([{ symbol: "OCDO.L" }]);
    expect(pageJson({ big: "x".repeat(100) }, { cap: 50 }).nextOffset).toBe(50);
  });
});
