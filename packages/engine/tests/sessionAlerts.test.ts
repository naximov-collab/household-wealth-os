import { describe, expect, it } from "vitest";
import {
  buildClearanceExpiringSessionAlerts,
  buildEarningsSessionAlerts,
  buildReadyToLookSessionAlerts,
  mergeSessionAlerts,
} from "../src/sessionAlerts.js";

describe("buildEarningsSessionAlerts", () => {
  it("keeps earnings today and tomorrow only", () => {
    const rows = buildEarningsSessionAlerts(
      [
        { symbol: "tsla", date: "2026-09-03" },
        { symbol: "nvda", date: "2026-09-04" },
        { symbol: "asml", date: "2026-09-08" },
      ],
      { asOf: "2026-09-03", maxDays: 1 },
    );
    expect(rows.map((r) => r.symbol)).toEqual(["TSLA", "NVDA"]);
    expect(rows[0]!.message).toContain("today");
    expect(rows[1]!.message).toContain("tomorrow");
  });

  it("dedupes by symbol", () => {
    const rows = buildEarningsSessionAlerts(
      [
        { symbol: "TSLA", date: "2026-09-04" },
        { symbol: "TSLA", date: "2026-09-03" },
      ],
      { asOf: "2026-09-03", maxDays: 1 },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.daysUntil).toBe(1);
  });
});

describe("buildClearanceExpiringSessionAlerts", () => {
  it("keeps clearances with ≤12h left", () => {
    const rows = buildClearanceExpiringSessionAlerts([
      { symbol: "tsla", hoursRemaining: 4, intent: "sell" },
      { symbol: "nvda", hoursRemaining: 20 },
      { symbol: "arm", hoursRemaining: 0 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.symbol).toBe("TSLA");
    expect(rows[0]!.kind).toBe("clearance-expiring");
    expect(rows[0]!.message).toMatch(/about 4 hours/);
  });
});

describe("mergeSessionAlerts", () => {
  it("orders earnings, then clearance, then ready", () => {
    const earn = buildEarningsSessionAlerts(
      [{ symbol: "TSLA", date: "2026-09-04" }],
      { asOf: "2026-09-03", maxDays: 1 },
    );
    const clear = buildClearanceExpiringSessionAlerts([
      { symbol: "ARM", hoursRemaining: 3 },
    ]);
    const ready = buildReadyToLookSessionAlerts(["SHOP"]);
    const merged = mergeSessionAlerts(earn, clear, ready);
    expect(merged.map((r) => r.kind)).toEqual([
      "earnings",
      "clearance-expiring",
      "ready-to-look",
    ]);
  });
});
