import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatDateTimeShort,
  formatRecordedAt,
  gbp,
  pct,
} from "./format";

describe("formatDateTime", () => {
  it("does not invent midnight on a calendar day", () => {
    expect(formatDateTime("2026-08-03")).toBe(formatDate("2026-08-03"));
    expect(formatDateTime("2026-08-03")).not.toMatch(/00:00/);
    expect(formatDateTime("2026-08-03T00:00:00.000Z")).toBe(
      formatDate("2026-08-03T00:00:00.000Z"),
    );
    expect(formatDateTime("2026-08-03T00:00:00.000Z")).not.toMatch(/00:00/);
    expect(formatDateTimeShort("2026-08-03")).toBe("3 Aug 2026");
    expect(formatDateTimeShort("2026-08-03T00:00:00.000Z")).not.toMatch(/00:00/);
  });

  it("keeps a measured clock", () => {
    const stamped = formatDateTime("2026-08-03T14:30:00.000Z");
    expect(stamped).toContain(",");
    expect(stamped).not.toBe(formatDate("2026-08-03T14:30:00.000Z"));
    expect(formatDateTimeShort("2026-08-03T14:30:00.000Z")).toMatch(/, /);
  });
});

describe("formatRecordedAt", () => {
  it("does not call the empty shared copy 1970", () => {
    expect(formatRecordedAt(null)).toBe("—");
    expect(formatRecordedAt("")).toBe("—");
    expect(formatRecordedAt("1970-01-01T00:00:00.000Z")).toBe("Not saved yet");
    expect(formatRecordedAt("1970-01-01T00:00:00.000Z")).not.toMatch(/1970/);
  });

  it("shows a real save time", () => {
    expect(formatRecordedAt("2026-09-22T09:15:00.000Z")).toMatch(/2026/);
    expect(formatRecordedAt("2026-09-22T09:15:00.000Z")).not.toBe("Not saved yet");
  });
});

describe("negative numbers", () => {
  it("use a true minus sign, not a hyphen", () => {
    expect(gbp(-1234)).toBe("−£1,234");
    expect(pct(-2.14)).toBe("−2.1%");
    expect(pct(3)).toBe("+3.0%");
    expect(gbp(50)).toBe("£50");
  });
});
