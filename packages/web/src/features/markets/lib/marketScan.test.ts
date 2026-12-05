import { describe, expect, it } from "vitest";
import { buildMarketScan, historyLine, topShare } from "@/features/markets/lib/marketScan";
import type { ScoutCandleScan } from "@/features/markets/lib/scoutCandleTypes";

const scan = {
  asOf: "2026-11-27",
  scanned: 1205,
  rows: [],
  rank: {
    asOf: "2026-11-27",
    pool: 494,
    list: { proven: true, edge: 0.0842, median: 0.0449, quartersAhead: 24, quarters: 35, holdoutEdge: 0.1983, net: 0.0677 },
    conviction: {
      "top1/v2/dip": { score: 99, expected: 0.056, bigWin: 0.2, loss: 0.43, cases: 128, crash: 0.17 },
      "top3/v1/high": { score: 21, expected: -0.028, bigWin: 0.01, loss: 0.6, cases: 138, crash: 0 },
    },
    rankExit: { mean: -0.0052, t: -0.85, cases: 1682, proven: false },
    rows: [
      { symbol: "SNDK", rank: 1, mom: 3.2, r3: 0.45, vol: 0.9, offHigh: 0.12, situation: "top1/v2/dip" },
      { symbol: "MU", rank: 9, mom: 1.4, r3: 0.2, vol: 0.32, offHigh: 0.01, situation: "top3/v1/high" },
      { symbol: "DELL", rank: 12, mom: 1.1, r3: 0.1, vol: 0.4, offHigh: 0.05, situation: null },
      { symbol: "TSLA", rank: 372, mom: -0.025, r3: 0.071, vol: 0.525, offHigh: 0.224, situation: null },
    ],
  },
  lab: {
    asOf: "2026-11-27",
    rule: "",
    scenarios: [{ id: "mom10", live: { holdings: ["MU", "SNDK", "TSLA"] } }],
  },
} as unknown as ScoutCandleScan;

describe("market scan card", () => {
  it("lists the lab's list minus what you hold, best conviction first", () => {
    const view = buildMarketScan(scan, ["tsla", "BMBL"])!;
    expect(view.buys.map((b) => [b.symbol, b.conviction])).toEqual([
      ["SNDK", 99],
      ["MU", 21],
    ]);
    expect(view.buys[0]!.facts).toBe("Top 1% of 494 · up 320% over the year · up 45% in 3 months · swings a lot · 12% off its high");
    expect(view.buys[0]!.history).toBe(
      "Similar past cases: 5.6% better than the market a quarter on average after costs; 1 in 5 became big winners (30%+ ahead); 43% trailed the market; 1 in 6 trailed it by 30% or more (128 cases).",
    );
  });

  it("says where each holding stands, faded first, with the faded-sell evidence once", () => {
    const view = buildMarketScan(scan, ["TSLA", "BMBL"])!;
    expect(view.holdings.map((h) => [h.symbol, h.status])).toEqual([
      ["TSLA", "faded"],
      ["BMBL", "unranked"],
    ]);
    expect(view.holdings[0]!.headline).toBe("Rank 372 of 494, in the bottom 30%: the scanner's sell signal, not proven on its own");
    expect(view.fadedEvidence).toBe(
      "The sell signal on its own: not statistically proven to work. In 1,682 past cases, shares that fell to the bottom 30% did 0.5% worse than shares still in the top half over the next quarter, too small a gap to rely on.",
    );
  });

  it("states the list's record with its caveat", () => {
    const view = buildMarketScan(scan, [])!;
    expect(view.listEvidence).toMatch(/^Proven to work: in ten years of prices this list beat the average share in 24 of 35 past quarters, by 4\.5% in a typical quarter/);
    expect(view.listEvidence).toMatch(/flattered/);
  });

  it("falls back to today's top 10 without the lab", () => {
    const view = buildMarketScan({ ...scan, lab: undefined }, [])!;
    expect(view.buys.map((b) => b.symbol).sort()).toEqual(["MU", "SNDK"]);
  });

  it("formats the pieces plainly", () => {
    expect(topShare(1, 494)).toBe("Top 1%");
    expect(topShare(60, 494)).toBe("Top 13%");
    expect(historyLine({ score: 50, expected: null, bigWin: null, loss: null, cases: 0, crash: null })).toBeNull();
  });
});

describe("the holding page line", () => {
  it("says where the share stands and, when faded, what selling on that has done", async () => {
    const { scanLineFor } = await import("@/features/markets/lib/marketScan");
    const line = scanLineFor(scan, "tsla")!;
    expect(line.status).toBe("faded");
    expect(line.headline).toBe("Rank 372 of 494, in the bottom 30%: the scanner's sell signal, not proven on its own");
    expect(line.evidence).toMatch(/^The sell signal on its own: not statistically proven to work/);
    expect(scanLineFor(scan, "SNDK")?.status).toBe("strong");
    expect(scanLineFor({ ...scan, rank: undefined }, "SNDK")).toBeNull();
  });
});

describe("topShare", () => {
  it("says top for the stronger half and bottom past halfway", () => {
    expect(topShare(13, 494)).toBe("Top 3%");
    expect(topShare(454, 494)).toBe("Bottom 9%");
    expect(topShare(494, 494)).toBe("Bottom 1%");
  });
});
