import { describe, expect, it } from "vitest";
import { householdCpiSource } from "./ukCpi";

describe("householdCpiSource", () => {
  it("names the index without a fetch status", () => {
    expect(householdCpiSource(false)).toBe("yearly UK price averages");
    expect(householdCpiSource(true)).toBe("the Bank of England price index");
    expect(householdCpiSource(false)).not.toMatch(/embed|fallback|fetch|offline/i);
    expect(householdCpiSource(true)).not.toMatch(/embed|fallback|fetch|database/i);
  });
});
