import { describe, expect, it } from "vitest";
import { scanIsStale, weekdaysSince } from "../src/scanFreshness";

const at = (iso: string) => new Date(iso);

describe("weekdaysSince", () => {
  it("is zero on the same day", () => {
    expect(weekdaysSince(at("2026-11-24T08:21:00Z"), at("2026-11-24T20:00:00Z"))).toBe(0);
  });
  it("skips the weekend", () => {
    // Friday night → Monday: one weekday (Monday).
    expect(weekdaysSince(at("2026-11-20T22:30:00Z"), at("2026-11-23T07:00:00Z"))).toBe(1);
  });
  it("counts each weekday after the start", () => {
    expect(weekdaysSince(at("2026-11-24T08:21:00Z"), at("2026-11-26T07:00:00Z"))).toBe(2);
  });
  it("is zero when now is earlier", () => {
    expect(weekdaysSince(at("2026-11-26T08:00:00Z"), at("2026-11-24T08:00:00Z"))).toBe(0);
  });
});

describe("scanIsStale", () => {
  it("is fresh the morning after one missed night", () => {
    // Published Tuesday morning (catch-up), Tuesday night missed, Wednesday 07:00.
    expect(scanIsStale("2026-11-24T08:21:29Z", at("2026-11-25T07:00:00Z"))).toBe(false);
  });
  it("is stale after two missed weeknights (this week's real case)", () => {
    expect(scanIsStale("2026-11-24T08:21:29Z", at("2026-11-26T07:00:00Z"))).toBe(true);
  });
  it("does not go stale over a weekend", () => {
    expect(scanIsStale("2026-11-20T22:40:00Z", at("2026-11-23T10:00:00Z"))).toBe(false);
  });
  it("needs a readable stamp", () => {
    expect(scanIsStale(null, at("2026-11-26T07:00:00Z"))).toBe(false);
    expect(scanIsStale("junk", at("2026-11-26T07:00:00Z"))).toBe(false);
  });
});
