import { describe, expect, it } from "vitest";
import {
  calendarEventsForSymbols,
  daysUntil,
  listCalendarEvents,
  parseEventSymbols,
} from "./events";

describe("parseEventSymbols", () => {
  it("dedupes, uppercases, and caps the list", () => {
    const syms = parseEventSymbols("tsla, TSLA, bad!, AVGO, NVDA");
    expect(syms).toEqual(["TSLA", "AVGO", "NVDA"]);
  });
});

describe("daysUntil", () => {
  it("counts calendar days from as-of to the event", () => {
    expect(daysUntil("2026-09-10", "2026-09-03T12:00:00.000Z")).toBe(7);
    expect(daysUntil("2026-09-03", "2026-09-03T08:00:00.000Z")).toBe(0);
    expect(daysUntil("2026-09-01", "2026-09-03T12:00:00.000Z")).toBe(-2);
  });
});

describe("curated calendar events", () => {
  it("lists non-earnings kinds inside the window", () => {
    const rows = listCalendarEvents({
      withinDays: 45,
      asOf: "2026-09-03T12:00:00.000Z",
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((e) => e.kind !== "earnings")).toBe(true);
    expect(rows.some((e) => e.kind === "index-inclusion")).toBe(true);
    expect(rows.some((e) => e.kind === "spin-off" || e.kind === "ipo")).toBe(
      true,
    );
  });

  it("filters by symbol", () => {
    const rows = calendarEventsForSymbols(["MELI", "NOPE"], {
      withinDays: 45,
      asOf: "2026-09-03T12:00:00.000Z",
    });
    expect(rows.every((e) => e.symbol === "MELI")).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("covers Demo Scout names beyond the original megacaps", () => {
    const rows = calendarEventsForSymbols(["SHOP", "SPOT", "AXON"], {
      withinDays: 45,
      asOf: "2026-09-03T12:00:00.000Z",
    });
    const syms = new Set(rows.map((e) => e.symbol));
    expect(syms.has("SHOP")).toBe(true);
    expect(syms.has("SPOT")).toBe(true);
    expect(syms.has("AXON")).toBe(true);
  });
});
