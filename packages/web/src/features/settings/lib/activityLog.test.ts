import { describe, expect, it } from "vitest";
import { pathLabel } from "@/features/settings/lib/activityLog";

describe("pathLabel", () => {
  it("uses the same names as the pages", () => {
    expect(pathLabel("/")).toBe("Today");
    expect(pathLabel("/cashflow")).toBe("Calendar");
    expect(pathLabel("/cashflow/history?focus=2026-08")).toBe("Categories");
    expect(pathLabel("/cashflow/forecast")).toBe("Plan");
    expect(pathLabel("/home-energy")).toBe("Home energy");
    expect(pathLabel("/debts")).toBe("Debts");
  });
});
