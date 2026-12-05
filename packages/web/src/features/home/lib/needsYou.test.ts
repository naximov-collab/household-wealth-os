import { describe, expect, it } from "vitest";
import type { HouseholdAlert } from "@investment-tracker/core";
import type { FiredAlert } from "@/features/settings/lib/phoneAlerts";
import { recentUnread } from "./serverAlertsStore";
import { needsYouCount } from "./useNeedsYou";

const fired = (id: string, firedAt: string, readAt: string | null = null): FiredAlert => ({
  id,
  symbol: "COIN",
  kind: "trend-broken",
  message: "COIN: trend broken",
  fired_at: firedAt,
  read_at: readAt,
});

const flag = (severity: HouseholdAlert["severity"]) =>
  ({ id: severity, severity, title: severity, body: "" }) as HouseholdAlert;

describe("recentUnread", () => {
  const now = Date.parse("2026-11-16T12:00:00Z");

  it("keeps unopened alerts from the last week only", () => {
    const rows = [
      fired("new", "2026-11-16T08:00:00Z"),
      fired("opened", "2026-11-16T08:00:00Z", "2026-11-16T09:00:00Z"),
      fired("old", "2026-11-01T08:00:00Z"),
    ];
    expect(recentUnread(rows, now).map((a) => a.id)).toEqual(["new"]);
  });
});

describe("needsYouCount", () => {
  it("counts unopened alerts plus high and medium flags only", () => {
    expect(
      needsYouCount({
        serverAlerts: [fired("a", "2026-11-16T08:00:00Z")],
        householdAlerts: [flag("high"), flag("medium"), flag("low"), flag("info")],
      }),
    ).toBe(3);
  });

  it("is zero when nothing needs the household", () => {
    expect(needsYouCount({ serverAlerts: [], householdAlerts: [flag("low")] })).toBe(0);
  });
});
