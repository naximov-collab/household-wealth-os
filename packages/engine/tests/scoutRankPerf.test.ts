import { describe, expect, it } from "vitest";
import {
  rankScoutCandidates,
  type ScoutLensId,
  type ScoutSnapshot,
} from "../src/scout.js";

function snap(i: number): ScoutSnapshot {
  const n = i / 1500;
  return {
    symbol: `S${i}`,
    name: `Name ${i}`,
    tags: i % 3 === 0 ? ["semis"] : ["other"],
    growth: n,
    quality: 1 - n,
    drawdownFromHigh: (i % 50) / 100,
    rsi: 20 + (i % 60),
    momentum: (i % 100) / 100,
    overlapsBookCluster: i % 17 === 0,
    fillsCoverageGap: i % 11 === 0,
    buyable: true,
    fundValScore: (i % 80) / 100,
  };
}

describe("rankScoutCandidates performance", () => {
  it("screens 1,500 cached names in well under two seconds", () => {
    const universe = Array.from({ length: 1_500 }, (_, i) => snap(i));
    const lenses: ScoutLensId[] = ["quality-growth", "fallen-angel"];
    const t0 = performance.now();
    const ranked = rankScoutCandidates(universe, lenses, { shortlistCap: 12 });
    const ms = performance.now() - t0;
    expect(ranked).toHaveLength(12);
    expect(ms).toBeLessThan(2_000);
  });
});
