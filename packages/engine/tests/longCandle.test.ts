import { describe, expect, it } from "vitest";
import type { DailyBar } from "../src/tape.js";
import { earlyCandleCopy, longCandleRead, weeklyCandles } from "../src/longCandle.js";

function fromWeekly(closes: number[]): DailyBar[] {
  const bars: DailyBar[] = [];
  const day = new Date(Date.UTC(2016, 0, 4));
  const nextBiz = (): string => {
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
      day.setUTCDate(day.getUTCDate() + 1);
    }
    const iso = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    return iso;
  };
  for (const close of closes) {
    for (let i = 0; i < 5; i++) {
      const px = close * (1 + (i - 2) * 0.002);
      const iso = nextBiz();
      const c = i === 4 ? close : px;
      bars.push([iso, px, Math.max(px, c) * 1.005, Math.min(px, c) * 0.995, c, 1000]);
    }
  }
  return bars;
}

describe("long weekly candles", () => {
  it("folds each calendar week into one candle", () => {
    const weeks = weeklyCandles(fromWeekly([10, 12, 11]));
    expect(weeks).toHaveLength(3);
    expect(weeks[1]!.c).toBe(12);
    expect(weeks[1]!.h).toBeGreaterThan(weeks[1]!.l);
  });

  it("holds a steady uptrend that is not at a blow-off", () => {
    const closes = Array.from({ length: 120 }, (_, i) => 100 + i * 0.4);
    const read = longCandleRead(fromWeekly(closes));
    expect(read?.stance).toBe("hold");
    expect(read?.above40w).toBe(true);
    expect(read?.sentence.startsWith("Hold.")).toBe(true);
    expect(read?.sentence.toLowerCase()).not.toContain("sell");
  });

  it("calls a recovery off a low a hold, not a peak", () => {
    const down = Array.from({ length: 80 }, (_, i) => 200 - i * 1.2);
    const up = Array.from({ length: 16 }, (_, i) => 104 + i * 2.2);
    const read = longCandleRead(fromWeekly([...down, ...up]));
    expect(read?.stance).toBe("hold");
    expect(read?.sentence).toMatch(/rebounding|turned up|turning up/i);
    expect(read?.eightWeekReturn).toBeGreaterThan(0);
  });

  it("marks a vertical run into a multi-year high as stretched, not a sale", () => {
    const base = Array.from({ length: 100 }, (_, i) => 50 + i * 0.15);
    const spike = Array.from({ length: 10 }, (_, i) => 65 * (1.08 ** (i + 1)));
    const read = longCandleRead(fromWeekly([...base, ...spike]));
    expect(read?.stance).toBe("stretched");
    expect(read?.kind).toBe("stretched");
    expect(read?.sentence).toMatch(/not a completed peak/);
    expect(read?.weeklyRsi).toBeGreaterThanOrEqual(70);
  });

  it("names a persistent weekly breakdown without turning it into an order", () => {
    const closes = Array.from({ length: 140 }, (_, i) => 300 - i * 1.4);
    const read = longCandleRead(fromWeekly(closes));
    expect(read?.stance).toBe("broken");
    expect(read?.kind).toBe("broken");
    expect(read?.sentence).toMatch(/not an instruction to sell/);
  });

  it("stays quiet with under twenty weeks", () => {
    expect(longCandleRead(fromWeekly(Array.from({ length: 19 }, (_, i) => 20 + i)))).toBeNull();
  });

  it("reads a recent listing (SpaceX-like, 24 weeks) as short history, never broken yet", () => {
    const listing = Array.from({ length: 24 }, (_, i) => 150 - i * 2.5);
    const read = longCandleRead(fromWeekly(listing));
    expect(read).not.toBeNull();
    expect(read?.weeks).toBe(24);
    expect(read?.kind).not.toBe("broken");
    expect(read?.above40w).toBe(false);
    // A falling listing: a plain stance, with the caveat in the same sentence.
    expect(read?.shortHistory).toBe(true);
    expect(read?.label).toBe("Early read: hold, wait to add");
    expect(read?.sentence).toMatch(/no sign of a turn yet/);
    expect(read?.sentence).toMatch(/Early read on 24 weeks since listing/);
  });

  it("names the stance of an early read from what there is", () => {
    const base = { weeks: 25, above40w: true, eightWeekReturn: 0.12, belowHigh3y: 0.2 };
    expect(earlyCandleCopy({ ...base, kind: "turned" }).action).toBe("add");
    expect(earlyCandleCopy({ ...base, kind: "stretched" }).label).toBe("Early read: wait to add");
    expect(earlyCandleCopy({ ...base, kind: "quiet" }).label).toBe("Early read: hold");
    const falling = earlyCandleCopy({ kind: "quiet", weeks: 25, above40w: false, eightWeekReturn: -0.16, belowHigh3y: 0.44 });
    expect(falling.action).toBe("wait");
    expect(falling.sentence).toContain("44% under its high since listing, down 16% over 8 weeks, below its average since listing");
  });

  it("marks a full-history read as not short", () => {
    const read = longCandleRead(fromWeekly(Array.from({ length: 120 }, (_, i) => 100 + i * 0.4)));
    expect(read?.shortHistory).toBe(false);
  });

  it("reads a 30-week straight climb at its high as stretched", () => {
    const read = longCandleRead(fromWeekly(Array.from({ length: 30 }, (_, i) => 20 + i)));
    expect(read?.kind).toBe("stretched");
    expect(read?.above40w).toBe(true);
  });

  it("reads two higher RSI lows on a falling price as strength, and ignores one", () => {
    const stem = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i / 2) * 4);
    const tail = [96, 88, 80, 74, 82, 90, 86, 78, 72, 68, 76, 84, 80, 74, 70, 66, 70, 72, 69];
    const read = longCandleRead(fromWeekly([...stem, ...tail]));
    expect(read?.kind).toBe("divergence");
    expect(read?.signals).toContain("divergence");
    expect(read?.weeklyRsi).toBeLessThan(48);
    expect(read?.sentence).toMatch(/higher low/);
    expect(read?.sentence).toMatch(/more than once/);
    expect(read?.sentence.toLowerCase()).not.toMatch(/\bbuy\b/);
    expect(read?.signalScore).toBeGreaterThan(0.04);
    expect(read?.signalScore).toBeLessThan(0.2);
    const oneStep = [92, 84, 74, 64, 56, 63, 70, 68, 66, 64, 62, 60];
    const single = longCandleRead(fromWeekly([...stem, ...oneStep]));
    expect(single?.kind).not.toBe("divergence");
  });

  it("reads a tight pause after a sharp rise as a flag", () => {
    const base = Array.from({ length: 46 }, () => 50);
    const pole = [54, 59, 65, 71, 78, 86];
    const flag = [84, 82, 83, 81, 84];
    const read = longCandleRead(fromWeekly([...base, ...pole, ...flag]));
    expect(read?.kind).toBe("flag");
    expect(read?.signals).toContain("flag");
    expect(read?.sentence).toMatch(/tight flag/);
  });

  it("reads two lower RSI highs on a rising price as an exit, and ignores one", () => {
    const stem = Array.from({ length: 46 }, (_, i) => 80 + i * 0.15);
    const tail = [90.22, 94.73, 98.05, 100.01, 98.51, 96.04, 95.08, 96.99, 99.9, 102.39, 103.93, 102.89, 101.35, 100.54, 101.74, 103.57, 104.61, 105.45, 104.92, 104.6];
    const read = longCandleRead(fromWeekly([...stem, ...tail]));
    expect(read?.kind).toBe("distribution");
    expect(read?.signals).toContain("bearish");
    expect(read?.stance).toBe("stretched");
    expect(read?.sentence).toMatch(/more than once/);
    expect(read?.sentence.toLowerCase()).not.toMatch(/\b(buy|sell now)\b/);
    const oneStep = tail.slice(0, 12);
    const single = longCandleRead(fromWeekly([...stem, ...oneStep]));
    expect(single?.kind).not.toBe("distribution");
  });
});
