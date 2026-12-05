import { describe, expect, it } from "vitest";
import type { ScoutSnapshot } from "@investment-tracker/engine";
import { watchInputFromSnap } from "./watchEval";

const snap: ScoutSnapshot = {
  symbol: "ASML",
  name: "ASML Holding",
  tags: ["semis"],
  growth: 0.7,
  quality: 0.8,
  drawdownFromHigh: 0.2,
  rsi: 42,
  momentum: 0.5,
  overlapsBookCluster: false,
  fillsCoverageGap: true,
  buyable: true,
  lastClose: 780,
  fundValScore: 0.68,
  eventDaysUntil: 4,
  eventKind: "earnings",
  eventLabel: "Earnings",
};

describe("watchInputFromSnap", () => {
  it("copies tape, price, valuation, and earnings", () => {
    const input = watchInputFromSnap("ASML", snap, [
      { kind: "price-below", value: 800 },
    ]);
    expect(input.price).toBe(780);
    expect(input.fundValScore).toBe(0.68);
    expect(input.earningsDaysUntil).toBe(4);
    expect(input.rsi).toBe(42);
  });

  it("prefers an explicit earnings day from the calendar", () => {
    const input = watchInputFromSnap("ASML", snap, [], {
      earningsDaysUntil: 1,
    });
    expect(input.earningsDaysUntil).toBe(1);
  });
});
