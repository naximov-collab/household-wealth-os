import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEarningsSessionAlerts } from "@investment-tracker/engine";
import { currentDate } from "@investment-tracker/core";
import { demoEarningsEvents, daysUntilEvent } from "./marketEvents";
import {
  SESSION_ALERT_DISMISS_KEY,
  dismissSessionAlertId,
  loadDismissedSessionAlertIds,
} from "./sessionAlerts";

describe("demo earnings → session alerts", () => {
  it("Demo fixture yields at least one today/tomorrow alert", () => {
    const asOf = currentDate();
    const events = demoEarningsEvents(["TSLA", "NVDA", "ASML", "ADBE"]);
    expect(events.length).toBeGreaterThan(0);
    expect(daysUntilEvent(events[0]!.date, asOf)).toBeLessThanOrEqual(1);
    const near = buildEarningsSessionAlerts(events, { asOf, maxDays: 1 });
    expect(near.length).toBeGreaterThanOrEqual(1);
    expect(near[0]!.kind).toBe("earnings");
  });
});

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("session alert dismissals persist on Live", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    localStorage.setItem("wealth-os-data-mode", "live");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a dismissed Ready-to-look id after a reload", () => {
    dismissSessionAlertId("ready:SSD");
    expect(loadDismissedSessionAlertIds().has("ready:SSD")).toBe(true);
    const raw = JSON.parse(localStorage.getItem(SESSION_ALERT_DISMISS_KEY)!) as {
      rows: { id: string }[];
    };
    expect(raw.rows.map((r) => r.id)).toEqual(["ready:SSD"]);
    expect(loadDismissedSessionAlertIds().has("ready:SSD")).toBe(true);
  });

  it("does not write the Live bag in Demo", () => {
    localStorage.setItem("wealth-os-data-mode", "demo");
    dismissSessionAlertId("ready:ASML");
    expect(loadDismissedSessionAlertIds().has("ready:ASML")).toBe(true);
    expect(localStorage.getItem(SESSION_ALERT_DISMISS_KEY)).toBeNull();
  });
});
