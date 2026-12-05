import { describe, expect, it } from "vitest";
import { toIsoDate } from "../src/dates.js";

describe("toIsoDate", () => {
  it("parses HL UK day-first dates so 13/08/2026 is August not invalid", () => {
    expect(toIsoDate("13/08/2026")).toBe("2026-08-13");
    expect(toIsoDate("09/06/2026")).toBe("2026-06-09");
    expect(toIsoDate("1/4/2026")).toBe("2026-04-01");
  });

  it("still accepts ISO dates", () => {
    expect(toIsoDate("2026-08-13")).toBe("2026-08-13");
  });
});
