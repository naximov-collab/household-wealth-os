import { describe, expect, it } from "vitest";
import type { DailyBar } from "../src/tape.js";
import { atrNow } from "../src/tape.js";
import {
  DAILY_SIGNALS,
  dailySignalFires,
  dailySignalsNow,
  type DailySignalId,
} from "../src/dailySignals.js";

/** Weekday bars from closes; open = previous close unless given. */
function barsFrom(
  rows: Array<number | { o: number; h: number; l: number; c: number; v?: number }>,
  start = "2022-01-03",
): DailyBar[] {
  const day = new Date(`${start}T00:00:00Z`);
  const out: DailyBar[] = [];
  let prev = typeof rows[0] === "number" ? rows[0] : rows[0]!.o;
  for (const row of rows) {
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
    const iso = day.toISOString().slice(0, 10);
    if (typeof row === "number") {
      const o = prev;
      out.push([iso, o, Math.max(o, row) * 1.004, Math.min(o, row) * 0.996, row, 1000]);
      prev = row;
    } else {
      out.push([iso, row.o, row.h, row.l, row.c, row.v ?? 1000]);
      prev = row.c;
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

/** Deterministic wobbly walk. */
function walk(n: number, seed = 7, drift = 0): number[] {
  let x = seed;
  let p = 100;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    x = (x * 16807) % 2147483647;
    p *= 1 + ((x / 2147483647) - 0.5) * 0.05 + drift;
    out.push(Math.round(p * 100) / 100);
  }
  return out;
}

const ids = (fires: { id: DailySignalId }[]) => new Set(fires.map((f) => f.id));

describe("daily signals never use later prices", () => {
  it("gives the same fires up to any day whether or not later bars exist", () => {
    const bars = barsFrom(walk(700, 11)).map((b, i): DailyBar => [b[0], b[1], b[2], b[3], b[4], 1000 + ((i * 7919) % 3000)]);
    const full = dailySignalFires(bars);
    for (const cut of [250, 333, 420, 512, 640]) {
      const prefix = dailySignalFires(bars.slice(0, cut)).map((f) => `${f.id}@${f.index}`);
      const fromFull = full.filter((f) => f.index < cut).map((f) => `${f.id}@${f.index}`);
      expect(prefix).toEqual(fromFull);
    }
  });

  it("covers every signal in the catalogue on a long varied history", () => {
    const seen = new Set<DailySignalId>();
    for (const seed of [3, 5, 7, 11, 13, 17, 19, 23]) {
      // Rough prices: gaps, long wicks, runs and volume spikes, like a real small cap.
      let x = seed;
      const rnd = () => {
        x = (x * 16807) % 2147483647;
        return x / 2147483647;
      };
      let p = 100;
      const bars: DailyBar[] = barsFrom(Array.from({ length: 1500 }, () => 1)).map((b) => {
        const o = p * (1 + (rnd() - 0.5) * 0.02);
        const c = o * (1 + (rnd() - 0.5) * 0.09);
        const h = Math.max(o, c) * (1 + rnd() * rnd() * 0.06);
        const l = Math.min(o, c) * (1 - rnd() * rnd() * 0.06);
        p = c;
        return [b[0], o, h, l, c, Math.round(1000 * (1 + rnd() * rnd() * 4))];
      });
      for (const id of ids(dailySignalFires(bars))) seen.add(id);
    }
    const missing = (Object.keys(DAILY_SIGNALS) as DailySignalId[]).filter((id) => !seen.has(id));
    expect(missing).toEqual([]);
  });
});

describe("moving-average crosses", () => {
  it("fires a golden cross when a long fall turns into a long rise", () => {
    const closes = [
      ...Array.from({ length: 220 }, (_, i) => 200 - i * 0.4),
      ...Array.from({ length: 120 }, (_, i) => 112 + i * 1.2),
    ];
    const fires = dailySignalFires(barsFrom(closes));
    expect(fires.some((f) => f.id === "golden-cross")).toBe(true);
    expect(fires.some((f) => f.id === "death-cross")).toBe(false);
  });
});

describe("volume-confirmed new high", () => {
  it("needs the volume, not just the price", () => {
    const base = barsFrom([...walk(300, 5, 0), 0]).slice(0, 300);
    const top = Math.max(...base.map((b) => b[2]));
    const quiet = [...base, ["2023-02-27", top, top * 1.03, top * 0.99, top * 1.02, 1000] as DailyBar];
    const loud = [...base, ["2023-02-27", top, top * 1.03, top * 0.99, top * 1.02, 2000] as DailyBar];
    const last = (bars: DailyBar[]) => dailySignalFires(bars).filter((f) => f.index === bars.length - 1).map((f) => f.id);
    expect(last(quiet)).not.toContain("high-52w-volume");
    expect(last(loud)).toContain("high-52w-volume");
  });
});

describe("candles", () => {
  const falling = Array.from({ length: 70 }, (_, i) => 150 - i);
  it("reads a bullish engulfing day after a fall", () => {
    const bars = barsFrom([
      ...falling,
      { o: 81, h: 81.5, l: 79.5, c: 80 },
      { o: 79.8, h: 82.5, l: 79.5, c: 82 },
    ]);
    const lastIds = dailySignalFires(bars).filter((f) => f.index === bars.length - 1).map((f) => f.id);
    expect(lastIds).toContain("engulfing-up");
  });
  it("reads a hammer after a fall", () => {
    const bars = barsFrom([...falling, { o: 80, h: 80.3, l: 75, c: 80.2 }]);
    const lastIds = dailySignalFires(bars).filter((f) => f.index === bars.length - 1).map((f) => f.id);
    expect(lastIds).toContain("hammer");
  });
});

describe("double bottom", () => {
  it("fires on the close above the peak between two equal lows", () => {
    const leg = (from: number, to: number, n: number) =>
      Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);
    const closes = [
      ...leg(120, 100, 40),
      ...leg(100, 80, 15),
      ...leg(80, 92, 12),
      ...leg(92, 80.5, 12),
      ...leg(80.5, 96, 14),
    ];
    const fires = dailySignalFires(barsFrom(closes));
    expect(fires.some((f) => f.id === "double-bottom")).toBe(true);
  });
});

describe("what shows now", () => {
  it("lists only fires from the last few sessions, each signal once", () => {
    const bars = barsFrom(walk(600, 13));
    const now = dailySignalsNow(bars);
    expect(now.every((r) => r.sessionsAgo <= 3)).toBe(true);
    expect(new Set(now.map((r) => r.id)).size).toBe(now.length);
  });

  it("gives ATR as a share of the price", () => {
    const bars = barsFrom(walk(100, 3));
    const a = atrNow(bars);
    expect(a).not.toBeNull();
    expect(a!.pct).toBeGreaterThan(0);
    expect(a!.pct).toBeLessThan(20);
  });
});
