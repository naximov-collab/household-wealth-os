import { describe, expect, it } from "vitest";
import { historicDailyCashflow } from "@investment-tracker/core";
import {
  cellFlows,
  cellNet,
} from "@/features/cashflow/lib/calendarHeat";
import {
  badgeMoney,
  buildLiveChartPoints,
  buildMonthDayCells,
  cellMoney,
  lowCashLevel,
  runningDayBalances,
} from "@/features/cashflow/lib/calendarModel";
import type { PlannedDayEvent, TimelineMonth } from "@investment-tracker/core";

function forecastMonth(
  ym: string,
  net: number,
  overallTotal: number | null = 27_759,
): TimelineMonth {
  return {
    month: ym,
    source: "forecast",
    historic: null,
    forecast: {
      income: net,
      spend: 0,
      net,
      scheduledIncome: net,
      scheduledExpense: 0,
      events: [],
    },
    impact: null,
    overallTotal,
  };
}

function plannedEvent(day: number, amount: number): PlannedDayEvent {
  return {
    id: `ev-${day}`,
    day,
    amount,
    label: "test",
    kind: amount >= 0 ? "income" : "spend",
  };
}

describe("buildLiveChartPoints", () => {
  it("fills quiet forecast days with zero so day zoom spans the window", () => {
    // No savings figure → the line falls back to each day's net.
    const ym = "2027-04";
    const months = [forecastMonth(ym, 5452, null)];
    const cells = buildMonthDayCells({
      month: ym,
      historicDays: [],
      events: [
        plannedEvent(15, 3500),
        plannedEvent(18, 3689),
        plannedEvent(21, -16),
      ],
    });
    const points = buildLiveChartPoints({
      months,
      zoom: "day",
      focusedMonth: ym,
      selectedDate: "2027-04-18",
      dayCells: cells,
    });
    expect(points.length).toBe(21);
    expect(points[0].key).toBe("2027-04-08");
    expect(points[points.length - 1].key).toBe("2027-04-28");
    for (const p of points) {
      expect(p.forecast).not.toBeNull();
      expect(p.monthNet).not.toBeNull();
    }
    expect(points[0].forecast).toBe(0);
    expect(points.find((p) => p.key === "2027-04-15")?.forecast).toBe(3500);
  });

  it("zeros quiet days in month zoom when events exist elsewhere", () => {
    const ym = "2027-04";
    const months = [forecastMonth(ym, 5452, null)];
    const cells = buildMonthDayCells({
      month: ym,
      historicDays: [],
      events: [plannedEvent(18, 5500)],
    });
    const points = buildLiveChartPoints({
      months,
      zoom: "month",
      focusedMonth: ym,
      selectedDate: null,
      dayCells: cells,
    });
    expect(points.length).toBe(30);
    const quiet = points.find((p) => p.key === "2027-04-10");
    expect(quiet?.forecast).toBe(0);
    expect(points.find((p) => p.key === "2027-04-18")?.forecast).toBe(5500);
  });

  it("plots the running cash balance when the month has a savings figure", () => {
    const ym = "2027-04";
    const prev = { ...forecastMonth("2027-03", 0), overallTotal: 10_000 };
    const cur = { ...forecastMonth(ym, 5452), overallTotal: 15_452 };
    const cells = buildMonthDayCells({
      month: ym,
      historicDays: [],
      events: [plannedEvent(18, 5500)],
    });
    const points = buildLiveChartPoints({
      months: [prev, cur],
      zoom: "month",
      focusedMonth: ym,
      selectedDate: null,
      dayCells: cells,
    });
    // Run-rate residual (−£48) is spread across 30 days; the spike lands on the 18th.
    const d17 = points.find((p) => p.key === "2027-04-17")!;
    const d18 = points.find((p) => p.key === "2027-04-18")!;
    const d30 = points.find((p) => p.key === "2027-04-30")!;
    expect(d18.forecast! - d17.forecast!).toBeCloseTo(5500 - 48 / 30, 0);
    expect(d30.forecast).toBe(15_452);
    expect(d30.overallTotal).toBe(15_452);
    // Every day is ahead of today, so nothing is drawn as statement cash.
    expect(points.every((p) => p.historic == null)).toBe(true);
    expect(d18.monthNet).toBe(5500);
  });
});

describe("day cell totals", () => {
  it("adds a transfer-tagged credit into the cell net", () => {
    const days = historicDailyCashflow(
      [
        {
          id: "1",
          accountId: "a",
          date: "2026-09-15",
          description: "Household credit",
          amount: 15_000,
          category: "Transfers",
        },
        {
          id: "2",
          accountId: "a",
          date: "2026-09-15",
          description: "Shop",
          amount: -291,
          category: "Shopping",
        },
      ],
      "2026-09",
      { dedupeMonzo: false },
    );
    const cells = buildMonthDayCells({
      month: "2026-09",
      historicDays: days,
      events: [],
    });
    const cell = cells.find((c) => c.date === "2026-09-15");
    const flow = cellFlows(cell!);
    expect(flow.inflow).toBe(15_000);
    expect(flow.outflow).toBe(291);
    expect(cellNet(flow)).toBe(14_709);
  });
});

describe("runningDayBalances", () => {
  const ym = "2027-04";
  const month = { ...forecastMonth(ym, -1_000), overallTotal: 500 };
  const cells = buildMonthDayCells({
    month: ym,
    historicDays: [],
    events: [plannedEvent(5, -900), plannedEvent(20, 200)],
  });

  it("lands on the month-end figure and flags the dip", () => {
    const map = runningDayBalances({
      month,
      prevTotal: 1_500,
      cells,
      lowBelow: 400,
    });
    // −£1,000 for the month: −£900 + £200 placed, −£300 spread over 30 days.
    expect(map.get("2027-04-30")?.balance).toBe(500);
    const d5 = map.get("2027-04-05")!;
    expect(d5.balance).toBe(Math.round(1_500 - 900 - (300 / 30) * 5));
    expect(d5.tone).toBe("ok");
    const d20 = map.get("2027-04-20")!;
    expect(d20.balance).toBe(Math.round(1_500 - 900 + 200 - (300 / 30) * 20));
    expect(d20.tone).toBe("ok");
    expect(
      runningDayBalances({ month, prevTotal: 1_500, cells, lowBelow: 700 }).get(
        "2027-04-05",
      )?.tone,
    ).toBe("low");
    expect(
      runningDayBalances({ month, prevTotal: 800, cells, lowBelow: 400 }).get(
        "2027-04-05",
      )?.tone,
    ).toBe("negative");
  });

  it("assumes no spread when the previous month is unknown", () => {
    const map = runningDayBalances({
      month,
      prevTotal: null,
      cells,
      lowBelow: 400,
    });
    expect(map.get("2027-04-30")?.balance).toBe(500);
    expect(map.get("2027-04-04")?.balance).toBe(500 + 900 - 200);
  });

  it("formats money for a phone-width cell", () => {
    expect(cellMoney(-1415)).toBe("−£1,415");
    expect(cellMoney(14_800)).toBe("£14.8k");
    expect(cellMoney(-123_456)).toBe("−£123k");
    expect(badgeMoney(7_915)).toBe("£7.9k");
    expect(badgeMoney(915)).toBe("£915");
    expect(badgeMoney(-1_234)).toBe("−£1.2k");
    expect(badgeMoney(15_452)).toBe("£15k");
    expect(lowCashLevel({ ...month, forecast: { ...month.forecast!, spend: 4_000 } })).toBe(800);
    expect(lowCashLevel(month)).toBe(250);
  });
});
