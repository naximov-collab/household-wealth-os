import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// UK household: month keys must follow the local (BST) calendar, not UTC.
beforeAll(() => {
  process.env.TZ = "Europe/London";
});

import { currentMonth } from "@investment-tracker/core";

describe("currentMonth", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses the local calendar month just after midnight in British Summer Time", () => {
    // 00:30 BST on 1 Sep 2026 is still 23:30 UTC on 31 Aug.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-01T00:30:00+01:00"));
    expect(new Date().toISOString().slice(0, 7)).toBe("2026-08");
    expect(currentMonth()).toBe("2026-09");
  });

  it("keeps the month when the local and UTC dates agree", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
    expect(currentMonth()).toBe("2026-01");
  });
});
