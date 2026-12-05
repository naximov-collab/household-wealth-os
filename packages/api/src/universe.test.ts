import { describe, expect, it } from "vitest";
import { rankScoutCandidates } from "../../engine/src/scout.ts";
import fundamentalsUs from "../data/fundamentals-us.json";
import {
  SCOUT_UNIVERSE_SEED,
  buildUniverseSnapshot,
  filterUniverse,
  parseTapeScores,
  seedEntryForSymbol,
  universeCounts,
} from "./universe";

describe("scout universe seed", () => {
  it("is unique, PAD-safe, and covers the four index sets", () => {
    const symbols = SCOUT_UNIVERSE_SEED.map((e) => e.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.length).toBeGreaterThan(1000);
    const counts = universeCounts(SCOUT_UNIVERSE_SEED);
    expect(counts.sp500).toBeGreaterThan(490);
    expect(counts.nasdaq100).toBeGreaterThan(90);
    expect(counts.ftse350).toBeGreaterThan(300);
    expect(counts.stoxx600).toBeGreaterThan(400);
    const leverage = SCOUT_UNIVERSE_SEED.filter((e) => !e.buyable);
    expect(leverage.length).toBeLessThan(10);
    expect(counts.trusts).toBeGreaterThan(5);
    expect(counts.curated).toBeGreaterThan(30);
  });

  it("filters by set", () => {
    const sp = filterUniverse(SCOUT_UNIVERSE_SEED, "sp500");
    expect(sp.length).toBeGreaterThan(490);
    expect(sp.every((e) => e.sets?.includes("sp500"))).toBe(true);
    const all = buildUniverseSnapshot({ set: "all" });
    expect(all.items.length).toBe(SCOUT_UNIVERSE_SEED.length);
    expect(all.set).toBe("all");
    expect(all.asOf).toBe("");
    expect(all.sessionDay).toBeNull();
  });

  it("overlays SEC Frames growth/quality on US Scout names", () => {
    expect(fundamentalsUs.count).toBeGreaterThan(400);
    expect(fundamentalsUs.items.length).toBe(fundamentalsUs.count);
    const aaplFrames = fundamentalsUs.items.find((r) => r.symbol === "AAPL");
    expect(aaplFrames).toBeTruthy();
    const seed = SCOUT_UNIVERSE_SEED.find((e) => e.symbol === "AAPL");
    expect(seed).toBeTruthy();
    expect(aaplFrames!.growth).not.toBe(seed!.growth);
    expect(aaplFrames!.quality).not.toBe(seed!.quality);
    const overlaid = seedEntryForSymbol("AAPL");
    expect(overlaid?.growth).toBe(aaplFrames!.growth);
    expect(overlaid?.quality).toBe(aaplFrames!.quality);
    const snap = buildUniverseSnapshot({ set: "all" }).items.find(
      (e) => e.symbol === "AAPL",
    );
    expect(snap?.growth).toBe(aaplFrames!.growth);
    expect(snap?.quality).toBe(aaplFrames!.quality);
    expect(snap?.fundamentalsSource).toBe("frames");
    const seedOnly = buildUniverseSnapshot({ set: "all" }).items.find(
      (e) => e.fundamentalsSource === "seed",
    );
    expect(seedOnly).toBeTruthy();
    expect(seedOnly?.symbol).not.toBe("AAPL");
  });

  it("overlays desktop tape scores onto RSI / drawdown / momentum", () => {
    const raw = {
      asOf: "2026-09-10T21:20:00.000Z",
      sessionDay: "2026-09-10",
      items: {
        AAPL: {
          rsi: 41.2,
          drawdownFromHigh: 0.22,
          momentum: 0.61,
          lastDay: "2026-09-10",
          lastClose: 178.45,
        },
      },
    };
    expect(parseTapeScores({ items: {} })).toBeNull();
    const scores = parseTapeScores(raw);
    expect(scores?.items.AAPL?.rsi).toBe(41.2);
    const snap = buildUniverseSnapshot({ set: "all", tapeScores: scores });
    const aapl = snap.items.find((e) => e.symbol === "AAPL");
    expect(aapl?.rsi).toBe(41.2);
    expect(aapl?.drawdownFromHigh).toBe(0.22);
    expect(aapl?.momentum).toBe(0.61);
    expect(aapl?.lastClose).toBe(178.45);
    expect(aapl?.tapeUpdatedAt).toBe("2026-09-10T21:20:00.000Z");
    expect(snap.asOf).toBe("2026-09-10T21:20:00.000Z");
    expect(snap.sessionDay).toBe("2026-09-10");
    const other = snap.items.find((e) => e.symbol !== "AAPL");
    // Names missing from last night's overlay must not invent mid-pack tape.
    expect(other?.rsi).toBeNull();
    expect(other?.drawdownFromHigh).toBe(0);
    expect(other?.momentum).toBe(0);
    expect(other?.tapeReady).toBe(false);
    expect(other?.tapeUpdatedAt).toBeNull();
    expect(other?.lastClose).toBeUndefined();
  });

  it("accepts compact overlay keys and lastClose-only rows without inventing tape", () => {
    const closeOnly = SCOUT_UNIVERSE_SEED.find((e) => e.symbol !== "AAPL")!.symbol;
    const scores = parseTapeScores({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        AAPL: { r: 41.2, d: 0.22, m: 0.61, c: 178.45 },
        [closeOnly]: { c: 12.5 },
      },
    });
    expect(scores?.items.AAPL?.lastClose).toBe(178.45);
    expect(scores?.items.AAPL?.rsi).toBe(41.2);
    expect(scores?.items[closeOnly]?.lastClose).toBe(12.5);
    expect(scores?.items[closeOnly]?.rsi).toBeNull();
    const snap = buildUniverseSnapshot({ set: "all", tapeScores: scores });
    const thin = snap.items.find((e) => e.symbol === closeOnly);
    const aapl = snap.items.find((e) => e.symbol === "AAPL");
    expect(aapl?.lastClose).toBe(178.45);
    expect(aapl?.tapeReady).toBe(true);
    expect(thin?.lastClose).toBe(12.5);
    expect(thin?.tapeReady).toBe(false);
  });

  it("passes session facts through and leaves them off names that were not published", () => {
    const scores = parseTapeScores({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        AAPL: { r: 48.2, d: 0.1, m: 0.55, c: 220, p: 0.88, x: 2.4, t: 0.5, s: 3.4 },
        MSFT: { r: 52, d: 0.08, m: 0.6, c: 410 },
      },
    });
    expect(scores?.items.AAPL?.rangePosition).toBe(0.88);
    expect(scores?.items.AAPL?.volumeVsMedian).toBe(2.4);
    expect(scores?.items.AAPL?.tightRange).toBe(0.5);
    expect(scores?.items.AAPL?.signalScore).toBe(3.4);
    expect(scores?.items.MSFT?.rangePosition).toBeUndefined();
    expect(scores?.items.MSFT?.tightRange).toBeUndefined();
    const snap = buildUniverseSnapshot({ set: "all", tapeScores: scores });
    const aapl = snap.items.find((e) => e.symbol === "AAPL");
    const msft = snap.items.find((e) => e.symbol === "MSFT");
    expect(aapl?.rangePosition).toBe(0.88);
    expect(aapl?.volumeVsMedian).toBe(2.4);
    expect(aapl?.tightRange).toBe(0.5);
    expect(aapl?.signalScore).toBe(3.4);
    expect(aapl?.tapeReady).toBe(true);
    expect(msft?.rangePosition).toBeUndefined();
    expect(msft?.tightRange).toBeUndefined();
    const other = snap.items.find((e) => e.symbol !== "AAPL" && e.symbol !== "MSFT");
    expect(other?.rangePosition).toBeUndefined();
    expect(other?.rsi).toBeNull();
  });

  it("passes a filing signal through and ignores a score with no fact", () => {
    const scores = parseTapeScores({
      asOf: "2026-09-21T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        AAPL: {
          f: "2026-09-15",
          b: 2,
          q: 3,
          h: "BRK:2026-08-14:2026-06-30",
          s: 3.2,
        },
        MSFT: { s: 4 },
        ONLY: { h: "BRK:2026-08-14:2026-06-30", s: 1 },
        NVDA: { f: "2026-09-15", b: 0, q: 1, s: 1 },
      },
    });
    expect(scores?.items.AAPL?.form4FileDate).toBe("2026-09-15");
    expect(scores?.items.AAPL?.form4BuyerCount).toBe(2);
    expect(scores?.items.AAPL?.form4PurchaseCount).toBe(3);
    expect(scores?.items.AAPL).not.toHaveProperty("new13f");
    expect(scores?.items.AAPL?.signalScore).toBe(3.2);
    expect(scores?.items.MSFT).toBeUndefined();
    expect(scores?.items.ONLY).toBeUndefined();
    expect(scores?.items.NVDA).toBeUndefined();
    const snap = buildUniverseSnapshot({ set: "all", tapeScores: scores });
    const aapl = snap.items.find((e) => e.symbol === "AAPL");
    expect(aapl?.form4BuyerCount).toBe(2);
    expect(aapl).not.toHaveProperty("new13f");
    expect(aapl?.signalScore).toBe(3.2);
    expect(aapl?.tapeReady).toBe(false);
  });

  it("does not let an unmeasured stamp or a 0.5 frames start outrank a measured name", () => {
    const scores = parseTapeScores({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        BAX: { r: 32, d: 0.4, m: 0.3 },
        ABNB: { r: 32, d: 0.4, m: 0.3 },
        "AFX.DE": { r: 32, d: 0.4, m: 0.3 },
      },
    });
    const items = buildUniverseSnapshot({ set: "all", tapeScores: scores }).items;
    const measured = items.find((e) => e.symbol === "BAX")!;
    const start = items.find((e) => e.symbol === "ABNB")!;
    const stamp = items.find((e) => e.symbol === "AFX.DE")!;
    const turnover = items.find((e) => e.symbol === "FTV")!;
    const curated = items.find((e) => e.symbol === "ASML")!;
    expect(measured.quality).not.toBeNull();
    expect(measured.growth).not.toBeNull();
    expect(measured.fundamentalsSource).toBe("frames");
    expect(start.quality).toBeNull();
    expect(start.growth).toBeNull();
    expect(start.fundamentalsSource).not.toBe("frames");
    expect(start.fundamentalsSource).not.toBe("seed");
    expect(stamp.quality).toBeNull();
    expect(stamp.growth).toBeNull();
    expect(turnover.growth).toBe(0.375);
    expect(turnover.quality).toBeNull();
    expect(curated.growth).toBe(0.72);
    expect(curated.quality).toBe(0.88);
    expect(curated.fundamentalsSource).toBe("seed");
    const ranked = rankScoutCandidates(
      [stamp, start, measured],
      ["quality-growth", "fallen-angel"],
    );
    expect(ranked[0]?.symbol).toBe("BAX");
    const startWhy = ranked.find((r) => r.symbol === "ABNB")?.reasons.join(" ") ?? "";
    expect(startWhy).not.toMatch(/Quality 50/);
    expect(startWhy).not.toMatch(/growth 50/);
    expect(startWhy).not.toMatch(/SEC filings/);
    const measuredWhy =
      ranked.find((r) => r.symbol === "BAX")?.reasons.join(" ") ?? "";
    expect(measuredWhy).toMatch(/turnover/i);
    expect(measuredWhy).not.toMatch(/\bgrowth\b/);
  });

  it("stamps curated fundValScore from fund-val-history scoutScores", () => {
    const snap = buildUniverseSnapshot({ set: "all" });
    const avgo = snap.items.find((e) => e.symbol === "AVGO");
    expect(avgo?.fundValScore).toBeGreaterThanOrEqual(0.6);
    const shop = snap.items.find((e) => e.symbol === "SHOP");
    expect(shop?.fundValScore).toBeGreaterThanOrEqual(0.6);
    const unknown = snap.items.find((e) => e.fundValScore == null);
    expect(unknown).toBeTruthy();
  });
});
