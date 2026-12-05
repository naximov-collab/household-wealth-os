import { describe, expect, it } from "vitest";
import {
  breakEvenBuyBackPrice,
  dealFee,
  evaluateClearance,
  refreshClearanceStates,
  roundTrip,
  type ClearanceRecord,
} from "../src/index.js";

describe("clearance window", () => {
  const base: ClearanceRecord = {
    id: "c1",
    symbol: "TSLA",
    stockName: "Tesla Inc",
    owner: "Alex",
    account: "ISA",
    intent: "swing-sell",
    state: "granted",
    requestedAt: "2026-09-01T10:00:00.000Z",
    grantedAt: "2026-09-01T12:00:00.000Z",
    validityHours: 48,
    updatedAt: "2026-09-01T12:00:00.000Z",
  };

  it("is active inside the 48-hour window", () => {
    const w = evaluateClearance(base, "2026-09-02T12:00:00.000Z");
    expect(w.active).toBe(true);
    expect(w.state).toBe("granted");
    expect(w.hoursRemaining).toBeCloseTo(24, 0);
  });

  it("lapses after the window", () => {
    const w = evaluateClearance(base, "2026-09-03T13:00:00.000Z");
    expect(w.active).toBe(false);
    expect(w.state).toBe("lapsed");
    const refreshed = refreshClearanceStates([base], "2026-09-03T13:00:00.000Z");
    expect(refreshed[0]!.state).toBe("lapsed");
  });
});

describe("HL costs", () => {
  it("tiers online dealing fees", () => {
    expect(dealFee(500)).toBe(5.95);
    expect(dealFee(2_000)).toBe(14.95);
    expect(dealFee(30_000)).toBe(34.95);
  });

  it("prices a US round trip and a break-even buy-back", () => {
    const rt = roundTrip({
      sellProceedsGbp: 10_000,
      buyNotionalGbp: 10_000,
      exchange: "US",
    });
    expect(rt.totalGbp).toBeGreaterThan(100);
    expect(rt.totalPct).toBeGreaterThan(0.02);
    const be = breakEvenBuyBackPrice({
      sellPrice: 250,
      shares: 40,
      exchange: "US",
    });
    expect(be).not.toBeNull();
    expect(be!).toBeLessThan(250);
  });
});
