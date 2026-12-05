import { describe, expect, it } from "vitest";
import { heldWeeklyFromSeries, mergeHeldWeekly, type HeldWeeklyRow } from "./heldWeekly";
import { composeStaleScanPush } from "./push";
import type { ScoutCandleScan } from "./candleScan";
import type { DailyBar } from "./yahoo";

/** Weekday bars from `start`, following `price(i)`. */
function bars(start: string, count: number, price: (i: number) => number): DailyBar[] {
  const out: DailyBar[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  let i = 0;
  while (out.length < count) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const c = price(i++);
      out.push([d.toISOString().slice(0, 10), c, c * 1.01, c * 0.99, c, 1000]);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const desktop: ScoutCandleScan = {
  asOf: "2026-11-23",
  scanned: 1136,
  rows: [
    { symbol: "SMCI", kind: "broken", weeklyRsi: 40, eightWeekReturn: -0.44, belowHigh3y: 0.8, above40w: false },
    { symbol: "TSLA", kind: "turned", weeklyRsi: 52, eightWeekReturn: 0.04, belowHigh3y: 0.23, above40w: true },
  ],
};

function heldRow(symbol: string, kind: HeldWeeklyRow["kind"], asOf: string): HeldWeeklyRow {
  return { symbol, kind, weeklyRsi: 30, eightWeekReturn: -0.2, belowHigh3y: 0.4, above40w: false, asOf, weeks: 200 };
}

describe("heldWeeklyFromSeries", () => {
  it("reads a long falling series as a weekly verdict dated by its last bar", () => {
    const series = {
      symbol: "abc",
      currency: "USD",
      bars: bars("2022-01-03", 1000, (i) => 200 - i * 0.15),
      updatedAt: "2026-01-01T00:00:00Z",
      source: "yahoo" as const,
    };
    const row = heldWeeklyFromSeries(series);
    expect(row?.symbol).toBe("ABC");
    expect(row?.asOf).toBe(series.bars[series.bars.length - 1]![0]);
    expect(row?.weeks).toBeGreaterThanOrEqual(40);
    expect(row?.above40w).toBe(false);
  });

  it("returns null when history is too short", () => {
    const series = {
      symbol: "NEW",
      currency: "USD",
      bars: bars("2026-09-01", 40, () => 100),
      updatedAt: "2026-11-01T00:00:00Z",
      source: "yahoo" as const,
    };
    expect(heldWeeklyFromSeries(series)).toBeNull();
  });
});

describe("mergeHeldWeekly", () => {
  it("carries over everything else the desktop published", () => {
    const withExtras = {
      ...desktop,
      dailySignals: { "golden-cross": { open: false, n: 1, edge: 0, t: 0, quarters: 0, from: null, excess: 0, net: 0, anyDay: 0 } },
      lab: { asOf: "2026-11-30", rule: "r", scenarios: [] },
    };
    const merged = mergeHeldWeekly(withExtras, [heldRow("TSLA", "broken", "2026-11-25")]);
    expect(merged?.scan.dailySignals?.["golden-cross"]?.n).toBe(1);
    expect(merged?.scan.lab?.asOf).toBe("2026-11-30");
  });

  it("prefers the Worker's newer read of a holding", () => {
    const merged = mergeHeldWeekly(desktop, [heldRow("TSLA", "broken", "2026-11-25")]);
    const tsla = merged?.scan.rows.find((r) => r.symbol === "TSLA");
    expect(tsla?.kind).toBe("broken");
    expect(merged?.asOfBySymbol.get("TSLA")).toBe("2026-11-25");
    expect(merged?.asOfBySymbol.get("SMCI")).toBe("2026-11-23");
  });

  it("keeps the desktop row when the Worker's read is older", () => {
    const merged = mergeHeldWeekly(desktop, [heldRow("SMCI", "quiet", "2026-11-20")]);
    expect(merged?.scan.rows.find((r) => r.symbol === "SMCI")?.kind).toBe("broken");
  });

  it("works with no desktop scan at all (the PC never ran)", () => {
    const merged = mergeHeldWeekly(null, [heldRow("GOOGL", "broken", "2026-11-25")]);
    expect(merged!.scan.rows.find((r) => r.symbol === "GOOGL")?.kind).toBe("broken");
  });

  it("is null when neither source has anything", () => {
    expect(mergeHeldWeekly(null, [])).toBeNull();
  });
});

describe("composeStaleScanPush", () => {
  it("names the day of the last run in UK time and opens Ideas", () => {
    const msg = composeStaleScanPush("2026-11-24T08:21:29Z");
    expect(msg.title).toBe("Ideas not updated");
    expect(msg.body).toContain("Tue 24 Nov");
    expect(msg.url).toBe("/markets/scout");
  });
});
