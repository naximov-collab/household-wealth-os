import { describe, expect, it } from "vitest";
import { buildChartLayers } from "@/features/markets/lib/holdingChartIndicators";
import type { DailyBar } from "@investment-tracker/engine";

describe("buildChartLayers", () => {
  it("produces candles, volume, and overlays for a long window", () => {
    const bars: DailyBar[] = [];
    let px = 100;
    for (let i = 0; i < 260; i++) {
      const day = `2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
      px += 0.2;
      bars.push([day, px, px + 1, px - 1, px, 5000 + i]);
    }
    const layers = buildChartLayers(bars);
    expect(layers.candles.length).toBe(260);
    expect(layers.volume.length).toBe(260);
    expect(layers.ma50.length).toBeGreaterThan(200);
    expect(layers.rsi.length).toBeGreaterThan(200);
    expect(layers.bbUpper.length).toBeGreaterThan(200);
  });
});
