import { describe, expect, it } from "vitest";
import {
  applySmartMoney13fOverlay,
  applyTrustedTrustOverlay,
  lensUsedLine,
  scoutTechnicalTips,
  type ScoutEventItem,
} from "@investment-tracker/engine";
import {
  applyUpcomingCalendar,
  DEMO_SCOUT_UNIVERSE,
  filterScoutUniverse,
} from "@/features/markets/lib/scoutUniverse";
import { LOOKTHROUGH_FUNDS } from "@/features/markets/lib/lookthroughFixture";
import { daysUntilEvent } from "@/features/markets/lib/marketEvents";
import marketEventsFile from "@/features/markets/data/market-events.json";

describe("filterScoutUniverse", () => {
  it("keeps the full list for All", () => {
    expect(filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "all")).toHaveLength(
      DEMO_SCOUT_UNIVERSE.length,
    );
  });

  it("filters Demo names that carry a set id", () => {
    const sp = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "sp500");
    expect(sp.map((i) => i.symbol)).toEqual(["AVGO"]);
    const nasdaq = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "nasdaq100");
    expect(nasdaq.map((i) => i.symbol).sort()).toEqual([
      "ARM",
      "AVGO",
      "AXON",
      "SPOT",
    ]);
    const stoxx = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "stoxx600");
    expect(stoxx.every((i) => i.sets?.includes("stoxx600"))).toBe(true);
    expect(stoxx.length).toBe(4);
  });

  it("stays empty when a set has no members instead of showing the full list", () => {
    const ftse = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "ftse350");
    expect(ftse).toEqual([]);
    const insiders = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "insider-buys");
    expect(insiders).toEqual([]);
    const events = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "event-calendar");
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((i) => i.eventDaysUntil != null)).toBe(true);
  });

  it("peers of book excludes held names and matches theme tags", () => {
    const peers = filterScoutUniverse(DEMO_SCOUT_UNIVERSE, "peers", {
      heldSymbols: ["AVGO"],
    });
    expect(peers.map((p) => p.symbol)).not.toContain("AVGO");
    expect(peers.some((p) => p.symbol === "ARM")).toBe(true);
  });

  it("held by trusts uses look-through overlay weights", () => {
    const stamped = applyTrustedTrustOverlay(
      DEMO_SCOUT_UNIVERSE,
      LOOKTHROUGH_FUNDS,
    );
    const hit = filterScoutUniverse(stamped, "trust-holdings");
    expect(hit.every((i) => (i.trustedTrustWeight ?? 0) > 0)).toBe(true);
    expect(hit.map((i) => i.symbol)).toEqual(
      expect.arrayContaining(["ASML", "MELI", "SPOT", "AXON"]),
    );
  });

  it("in 13F books uses smart-money overlay weights", () => {
    const stamped = applySmartMoney13fOverlay(DEMO_SCOUT_UNIVERSE, [
      { symbol: "ASML", weight: 0.04, managerLabels: ["Baillie Gifford"] },
      { symbol: "SPOT", weight: 0.02, managerLabels: ["ARK"] },
    ]);
    const hit = filterScoutUniverse(stamped, "smart-money-13f");
    expect(hit.map((i) => i.symbol).sort()).toEqual(["ASML", "SPOT"]);
  });
});

/** Calendar rows still inside the 45-day window, same rule as the Scout page. */
function calendarStillAhead(asOf: string): ScoutEventItem[] {
  const rows =
    (
      marketEventsFile as {
        items?: Array<{
          symbol?: string;
          kind?: string;
          date?: string;
          title?: string;
        }>;
      }
    ).items ?? [];
  const out: ScoutEventItem[] = [];
  for (const row of rows) {
    const symbol = String(row.symbol ?? "").trim().toUpperCase();
    const date = String(row.date ?? "").slice(0, 10);
    if (!symbol || !date) continue;
    const daysUntil = daysUntilEvent(date, asOf);
    if (daysUntil < 0 || daysUntil > 45) continue;
    out.push({
      symbol,
      kind: String(row.kind ?? "guidance"),
      date,
      title: row.title?.trim(),
      daysUntil,
    });
  }
  return out;
}

describe("applyUpcomingCalendar", () => {
  const asOf = "2026-09-22";

  it("drops a frozen earnings offset when the calendar has no date still ahead", () => {
    const seed = DEMO_SCOUT_UNIVERSE.find((s) => s.symbol === "ASML")!;
    expect(seed.eventDaysUntil).toBe(5);
    expect(seed.eventLabel).toBe("Earnings");
    const out = applyUpcomingCalendar(DEMO_SCOUT_UNIVERSE, calendarStillAhead(asOf));
    const asml = out.find((s) => s.symbol === "ASML")!;
    expect(asml.eventDaysUntil).toBeUndefined();
    expect(asml.eventLabel).toBeUndefined();
    expect(scoutTechnicalTips(asml).join(" ")).not.toMatch(/Earnings in 5 days/);
    expect(
      filterScoutUniverse(out, "event-calendar").map((s) => s.symbol),
    ).not.toContain("ASML");
  });

  it("counts down from a calendar date still ahead and uses that row’s title", () => {
    const out = applyUpcomingCalendar(DEMO_SCOUT_UNIVERSE, calendarStillAhead(asOf));
    const itx = out.find((s) => s.symbol === "ITX.MC")!;
    expect(itx.eventDaysUntil).toBe(1);
    expect(itx.eventLabel).toBe("European index weight review");
    expect(scoutTechnicalTips(itx).join(" ")).toMatch(
      /European index weight review tomorrow — already on the calendar/,
    );
    const rhm = out.find((s) => s.symbol === "RHM.DE")!;
    expect(rhm.eventDaysUntil).toBe(4);
    expect(rhm.eventLabel).toBe("Defence order / guidance window");
    const names = filterScoutUniverse(out, "event-calendar").map((s) => s.symbol);
    expect(names).toEqual(expect.arrayContaining(["ITX.MC", "RHM.DE"]));
    expect(names).not.toContain("ASML");
  });

  it("does not invent a date from an offset that has none", () => {
    const row = {
      ...DEMO_SCOUT_UNIVERSE.find((s) => s.symbol === "SHOP")!,
      eventDaysUntil: 5,
      eventKind: "earnings",
      eventLabel: "Earnings",
    };
    const out = applyUpcomingCalendar(
      [row],
      [
        {
          symbol: "SHOP",
          kind: "earnings",
          date: "",
          title: "Earnings",
          daysUntil: 5,
        },
      ],
    );
    expect(out[0]?.eventDaysUntil).toBeUndefined();
    expect(out[0]?.eventLabel).toBeUndefined();
    expect(filterScoutUniverse(out, "event-calendar")).toEqual([]);
    expect(scoutTechnicalTips(out[0]!).join(" ")).not.toMatch(/Earnings/);
  });

  it("leaves the event off the lens line when this name has no date ahead", () => {
    const out = applyUpcomingCalendar(DEMO_SCOUT_UNIVERSE, calendarStillAhead(asOf));
    const asml = out.find((s) => s.symbol === "ASML")!;
    const line = lensUsedLine(["quality-growth", "fallen-angel", "event"], asml);
    expect(line).toMatch(/Events/);
    expect(line).not.toMatch(/the event already on the name/);
    expect(line).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    const dated = lensUsedLine(
      ["quality-growth", "fallen-angel", "event"],
      out.find((s) => s.symbol === "ITX.MC")!,
    );
    expect(dated).toMatch(/the event already on the name/);
    expect(dated).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
