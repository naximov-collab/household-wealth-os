import { describe, expect, it } from "vitest";
import {
  describeTapeDisagreement,
  type ScoutSnapshot,
} from "@investment-tracker/engine";
import { enrichScoutWithTape } from "@/features/markets/lib/scoutTapeEnrich";

function snap(partial: Partial<ScoutSnapshot> & Pick<ScoutSnapshot, "symbol">): ScoutSnapshot {
  return {
    name: partial.name ?? partial.symbol,
    tags: [],
    growth: 0.5,
    quality: 0.5,
    drawdownFromHigh: 0.1,
    rsi: 55,
    momentum: 0.4,
    overlapsBookCluster: false,
    fillsCoverageGap: false,
    buyable: true,
    ...partial,
  };
}

describe("enrichScoutWithTape", () => {
  it("does not replace last night's published tape with the household chart", () => {
    const universe = [
      snap({
        symbol: "AVGO",
        rsi: 48,
        drawdownFromHigh: 0.18,
        momentum: 0.7,
        lastClose: 300,
        tapeReady: true,
        tapeUpdatedAt: "2026-09-11T05:07:32.278Z",
      }),
      snap({
        symbol: "SHOP",
        rsi: null,
        drawdownFromHigh: 0,
        momentum: 0,
        tapeReady: false,
      }),
    ];
    const out = enrichScoutWithTape(universe, {
      AVGO: {
        rsi: 28,
        drawdownFromHigh: 0.42,
        momentum: 0.3,
        lastClose: 312,
        lastDay: "2026-09-12",
        above50: true,
        above200: false,
      },
      SHOP: {
        rsi: 61,
        drawdownFromHigh: 0.2,
        momentum: 0.4,
        lastClose: 99,
        lastDay: "2026-09-12",
      },
    });
    expect(out[0]!.rsi).toBe(48);
    expect(out[0]!.drawdownFromHigh).toBe(0.18);
    expect(out[0]!.lastClose).toBe(300);
    expect(out[0]!.tapeUpdatedAt).toBe("2026-09-11T05:07:32.278Z");
    expect(out[0]!.aboveMa50).toBe(true);
    expect(out[0]!.aboveMa200).toBe(false);
    expect(out[1]!.rsi).toBeNull();
    expect(out[1]!.lastClose).toBeUndefined();
    expect(out[1]!.tapeReady).toBe(false);
  });

  it("keeps a label when household bars and the overnight overlay are different series", () => {
    const out = enrichScoutWithTape(
      [
        snap({
          symbol: "AVGO",
          rsi: 48,
          tapeReady: true,
          tapeUpdatedAt: "2026-09-10T21:20:00.000Z",
        }),
      ],
      {
        AVGO: {
          rsi: 61,
          drawdownFromHigh: 0.2,
          momentum: 0.4,
          lastClose: 100,
          lastDay: "2026-09-11",
        },
      },
    );
    expect(out[0]!.rsi).toBe(48);
    expect(out[0]!.tapeSplit?.scoutRsi).toBe(48);
    expect(out[0]!.tapeSplit?.holdingRsi).toBe(61);
    const label = describeTapeDisagreement(out[0]!.tapeSplit);
    expect(label).toMatch(/Holding chart RSI 61/);
    expect(label).toMatch(/overnight Ideas prices RSI 48/);
    expect(label).toMatch(/different series/);
  });

  it("does not label when the household chart matches the overnight tape", () => {
    const out = enrichScoutWithTape(
      [
        snap({
          symbol: "AVGO",
          rsi: 48.2,
          tapeReady: true,
          tapeUpdatedAt: "2026-09-10",
        }),
      ],
      {
        AVGO: {
          rsi: 47.6,
          drawdownFromHigh: 0.2,
          momentum: 0.4,
          lastDay: "2026-09-10",
        },
      },
    );
    expect(out[0]!.tapeSplit).toBeUndefined();
  });
});
