import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scoutFieldsFromBars } from "../src/scout.js";
import type { DailyBar } from "../src/tape.js";
import { scoutFieldsFromBars as scriptFields } from "../../../scripts/lib/scout-tape-fields.mjs";

describe("desktop scout-tape-fields matches engine", () => {
  it("returns the same RSI / drawdown / momentum on a falling tape", () => {
    const bars: DailyBar[] = [];
    let px = 100;
    for (let i = 0; i < 260; i++) {
      const day = `2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
      px = Math.max(40, px - 0.2);
      bars.push([day, px, px + 1, px - 1, px, 1000]);
    }
    const engine = scoutFieldsFromBars(bars);
    const desktop = scriptFields(bars);
    expect(desktop).toEqual(engine);
    expect(desktop?.drawdownFromHigh).toBeGreaterThan(0.2);
    expect(desktop?.rsi).not.toBeNull();
  });

  it("returns unknown drawdown and momentum on short bars in both ports", () => {
    const bars: DailyBar[] = [];
    let px = 50;
    for (let i = 0; i < 20; i++) {
      px += 0.5;
      bars.push([`2026-08-${String(i + 1).padStart(2, "0")}`, px, px + 1, px - 1, px, 100]);
    }
    const engine = scoutFieldsFromBars(bars);
    const desktop = scriptFields(bars);
    expect(desktop).toEqual(engine);
    expect(desktop?.drawdownFromHigh).toBeNull();
    expect(desktop?.momentum).toBeNull();
    expect(desktop?.lastClose).toBe(px);
  });

  it("publishes the same session facts when the last bar is that session", () => {
    const sessionDay = "2026-09-18";
    const bars: DailyBar[] = [];
    for (let i = 0; i < 70; i++) {
      const day =
        i === 69
          ? sessionDay
          : new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      const close = i % 2 === 0 ? 100 : 101;
      const frac = i < 60 ? 0.04 : 0.02;
      const half = (frac * close) / 2;
      if (i < 69) {
        bars.push([day, close, close + half, close - half, close, 1_000]);
      } else {
        bars.push([day, 99.8, 100, 99, 99.8, 2_500]);
      }
    }
    const engine = scoutFieldsFromBars(bars, sessionDay);
    const desktop = scriptFields(bars, sessionDay);
    expect(desktop).toEqual(engine);
    expect(desktop?.rangePosition).toBeGreaterThanOrEqual(0.75);
    expect(desktop?.volumeVsMedian).toBeGreaterThanOrEqual(2);
    expect(desktop?.tightRange).toBeLessThanOrEqual(0.6);
    expect(scriptFields(bars)).not.toHaveProperty("rangePosition");
    expect(scriptFields(bars)).not.toHaveProperty("tightRange");
  });

  it("keeps the desktop port next to the engine function", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const src = readFileSync(join(root, "scripts/lib/scout-tape-fields.mjs"), "utf8");
    expect(src).toContain("scoutFieldsFromBars");
    expect(src).toContain("MOMENTUM_LOOKBACK");
    expect(src).toContain("DRAWDOWN_MIN_BARS");
  });
});
