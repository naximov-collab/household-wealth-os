import { describe, expect, it } from "vitest";
import { buildDemoCashflowBook } from "../src/demoCashflow";
import {
  buildCashflowTimeline,
  expectedMonthFlow,
  monthRange,
  plannedEventsForMonth,
  plannedMonthTotals,
} from "../src/cashflowTimeline";
import type { HistoricMonthRow } from "../src/historicCashflow";
import type { CashflowItem } from "../src/cashflow";
import { RECURRING_NOTE } from "../src/recurringCashflow";

function hist(
  month: string,
  income: number,
  spend: number,
  extra: Partial<HistoricMonthRow> = {},
): HistoricMonthRow {
  const transferIn = extra.transferIn ?? 0;
  const transferOut = extra.transferOut ?? 0;
  return {
    month,
    income,
    spend,
    net: income - spend,
    transferIn,
    transferOut,
    txnCount: 4,
    byCategory: [],
    transactionIds: [],
    ...extra,
  };
}

describe("monthRange", () => {
  it("walks inclusive months", () => {
    expect(monthRange("2026-06", "2026-08")).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
    ]);
  });
});

describe("expectedMonthFlow", () => {
  it("adds scheduled January HMRC on top of run-rate", () => {
    const book = buildDemoCashflowBook();
    const jan = expectedMonthFlow(book.items, "2027-01");
    const aug = expectedMonthFlow(book.items, "2026-08");
    expect(jan.scheduledExpense).toBe(4800);
    expect(jan.spend).toBeGreaterThan(aug.spend);
    expect(jan.events.some((e) => e.includes("HMRC"))).toBe(true);
    expect(aug.scheduledExpense).toBe(0);
  });
});

describe("plannedEventsForMonth", () => {
  it("places undated regular pay and bills on the 1st so the days match the month", () => {
    const month = "2026-09";
    const items: CashflowItem[] = [
      {
        id: "pay",
        label: "Pay",
        kind: "income",
        amount: 2_000,
        cadence: "monthly",
        person: "joint",
      },
      {
        id: "rent",
        label: "Rent",
        kind: "bill",
        amount: 800,
        cadence: "monthly",
        person: "joint",
      },
    ];
    const flow = expectedMonthFlow(items, month);
    const events = plannedEventsForMonth(items, month);
    const income = events
      .filter((e) => e.amount > 0)
      .reduce((s, e) => s + e.amount, 0);
    const spend = events
      .filter((e) => e.amount < 0)
      .reduce((s, e) => s + -e.amount, 0);
    expect(income).toBe(flow.income);
    expect(spend).toBe(flow.spend);
    expect(events.every((e) => e.day === 1)).toBe(true);
    // A full statement month already has its days — do not paint the plan on again.
    expect(plannedEventsForMonth(items, month, new Set([month]))).toEqual([]);

    const months = buildCashflowTimeline({
      historicMonths: [],
      items,
      horizonMonths: 0,
      today: month,
      todayDate: "2026-09-21",
      savingsBaseline: 5_000,
      savingsAsOf: "2026-09-21",
    });
    const sep = months.find((m) => m.month === month);
    const days = 30;
    const tail = Math.round(((flow.net * (days - 21)) / days) * 100) / 100;
    expect(sep?.overallTotal).toBe(Math.round((5_000 + tail) * 100) / 100);
  });

  it("places dated notes on that day, otherwise the 1st", () => {
    const book = buildDemoCashflowBook();
    const nov = plannedEventsForMonth(book.items, "2026-11");
    const sale = nov.find((e) => /Share sale/.test(e.label));
    expect(sale?.day).toBe(1);
    expect(sale?.amount).toBe(12_000);
    expect(sale?.spread).toBeFalsy();
    const regulars = nov.filter((e) => e.spread);
    expect(regulars.length).toBeGreaterThan(0);
    expect(regulars.every((e) => e.day === 1)).toBe(true);

    const withDay = plannedEventsForMonth(
      [
        {
          id: "x",
          label: "HMRC",
          kind: "bill",
          amount: 1000,
          cadence: "once",
          whenMonth: "2026-09",
          person: "alex",
          notes: "Due on the 15th",
        },
      ],
      "2026-09",
    );
    expect(withDay[0].day).toBe(15);
    expect(withDay[0].amount).toBe(-1000);
  });

  it("projects monthly plans onto later months on the same day", () => {
    const items = [
      {
        id: "m",
        label: "Storage",
        kind: "bill" as const,
        amount: 80,
        cadence: "monthly" as const,
        whenMonth: "2026-09",
        person: "joint" as const,
        notes: "on the 12th",
      },
    ];
    const sep = plannedEventsForMonth(items, "2026-09");
    const oct = plannedEventsForMonth(items, "2026-10");
    const aug = plannedEventsForMonth(items, "2026-08");
    expect(aug).toEqual([]);
    expect(sep[0]?.day).toBe(12);
    expect(sep[0]?.amount).toBe(-80);
    expect(oct[0]?.day).toBe(12);
    expect(expectedMonthFlow(items, "2026-10").scheduledExpense).toBe(80);
  });
});

describe("buildCashflowTimeline", () => {
  it("keeps historic and forecast distinct and computes impact", () => {
    const book = buildDemoCashflowBook();
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 7200, 4000), hist("2026-08", 7200, 5100)],
      items: book.items,
      horizonMonths: 3,
      today: "2026-08",
    });
    const jul = months.find((m) => m.month === "2026-07");
    const nov = months.find((m) => m.month === "2026-11");
    expect(jul?.source).toBe("both");
    expect(jul?.historic?.net).toBe(3200);
    expect(jul?.forecast?.net).toBeDefined();
    expect(jul?.impact).toBe(
      Math.round(((jul?.historic?.net ?? 0) - (jul?.forecast?.net ?? 0)) * 100) /
        100,
    );
    expect(nov?.source).toBe("forecast");
    expect(nov?.historic).toBeNull();
    expect(nov?.forecast?.scheduledIncome).toBe(12_000);
    expect(months[0].month).toBe("2026-07");
    expect(months[months.length - 1].month).toBe("2026-11");
  });

  it("does not invent forecast when the plan is empty", () => {
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-08", 1000, 200)],
      items: [],
      horizonMonths: 2,
      today: "2026-08",
    });
    const aug = months.find((m) => m.month === "2026-08");
    expect(aug?.source).toBe("historic");
    expect(aug?.forecast).toBeNull();
  });

  it("walks cash as-of-date back through historic nets and forward through forecast", () => {
    const book = buildDemoCashflowBook();
    const months = buildCashflowTimeline({
      historicMonths: [
        hist("2026-06", 1000, 0),
        hist("2026-07", 2000, 0),
        hist("2026-08", 500, 0),
      ],
      items: book.items,
      horizonMonths: 2,
      today: "2026-08",
      savingsBaseline: 10_000,
    });
    const jun = months.find((m) => m.month === "2026-06");
    const jul = months.find((m) => m.month === "2026-07");
    const aug = months.find((m) => m.month === "2026-08");
    const sep = months.find((m) => m.month === "2026-09");
    const oct = months.find((m) => m.month === "2026-10");
    expect(aug?.overallTotal).toBe(10_000);
    // End of July = now − August statement net (500).
    expect(jul?.overallTotal).toBe(9_500);
    // End of June = end of July − July net (2000).
    expect(jun?.overallTotal).toBe(7_500);
    expect(sep?.overallTotal).toBe(
      Math.round((10_000 + (sep?.forecast?.net ?? 0)) * 100) / 100,
    );
    expect(oct?.overallTotal).toBe(
      Math.round(
        (10_000 + (sep?.forecast?.net ?? 0) + (oct?.forecast?.net ?? 0)) * 100,
      ) / 100,
    );
  });

  it("carries the current month's surplus into later months (Sep → Oct)", () => {
    // Salary on the 15th, rent on the 1st, nothing else. Balance seen on 1 Sep.
    const items: CashflowItem[] = [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 14_800,
        cadence: "monthly",
        person: "alex",
        notes: `${RECURRING_NOTE} · key=salary · around the 15th · 6 hits`,
      },
      {
        id: "rent",
        label: "Rent",
        kind: "bill",
        amount: 1_611,
        cadence: "monthly",
        person: "joint",
        notes: `${RECURRING_NOTE} · key=rent · around the 2nd · 6 hits`,
      },
    ];
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-08", 7_000, 5_000)],
      items,
      horizonMonths: 2,
      today: "2026-09",
      todayDate: "2026-09-01",
      savingsBaseline: 6_333,
      savingsAsOf: "2026-09-01",
    });
    const aug = months.find((m) => m.month === "2026-08");
    const sep = months.find((m) => m.month === "2026-09");
    const oct = months.find((m) => m.month === "2026-10");
    const sepNet = sep?.forecast?.net ?? 0;
    const octNet = oct?.forecast?.net ?? 0;
    expect(sepNet).toBe(14_800 - 1_611);
    // Nothing planned on the 1st itself, so the whole month is still to come.
    expect(sep?.overallTotal).toBe(6_333 + sepNet);
    // October starts from the end of September, not from today's balance.
    expect(oct?.overallTotal).toBe(6_333 + sepNet + octNet);
    // Walking back: end of August is today's balance (no September flow yet).
    expect(aug?.overallTotal).toBe(6_333);
  });

  it("only counts what is still to come after the day the balance was seen", () => {
    const items: CashflowItem[] = [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 3_000,
        cadence: "monthly",
        person: "alex",
        notes: `${RECURRING_NOTE} · key=salary · around the 15th · 6 hits`,
      },
      {
        id: "groceries",
        label: "Groceries",
        kind: "bill",
        amount: 600,
        cadence: "monthly",
        person: "joint",
      },
    ];
    // Balance seen on 20 Sep: salary already landed, 10 of 30 grocery days left.
    const months = buildCashflowTimeline({
      historicMonths: [],
      items,
      horizonMonths: 1,
      today: "2026-09",
      todayDate: "2026-09-20",
      savingsBaseline: 5_000,
      savingsAsOf: "2026-09-20",
    });
    const sep = months.find((m) => m.month === "2026-09");
    const oct = months.find((m) => m.month === "2026-10");
    expect(sep?.overallTotal).toBe(5_000 - 200);
    expect(oct?.overallTotal).toBe(5_000 - 200 + 2_400);
  });

  it("uses a statement-dated balance as that month's closing figure", () => {
    const items: CashflowItem[] = [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 3_000,
        cadence: "monthly",
        person: "alex",
      },
    ];
    // Accounts last updated from the August statement; today is 20 Sep.
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 2_000, 1_000), hist("2026-08", 2_500, 1_000)],
      items,
      horizonMonths: 1,
      today: "2026-09",
      todayDate: "2026-09-20",
      savingsBaseline: 9_000,
      savingsAsOf: "2026-08-31",
    });
    const jul = months.find((m) => m.month === "2026-07");
    const aug = months.find((m) => m.month === "2026-08");
    const sep = months.find((m) => m.month === "2026-09");
    const oct = months.find((m) => m.month === "2026-10");
    expect(aug?.overallTotal).toBe(9_000);
    expect(jul?.overallTotal).toBe(9_000 - 1_500);
    // Whole of September's plan still lies ahead of the August balance.
    expect(sep?.overallTotal).toBe(12_000);
    expect(oct?.overallTotal).toBe(15_000);
  });

  it("measures a half-finished month against the forecast due so far, and keeps it out of typical", () => {
    const items: CashflowItem[] = [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 3_000,
        cadence: "monthly",
        person: "alex",
        notes: `${RECURRING_NOTE} · key=salary · around the 25th · 6 hits`,
      },
      {
        id: "groceries",
        label: "Groceries",
        kind: "bill",
        amount: 600,
        cadence: "monthly",
        person: "joint",
      },
    ];
    // Statement uploaded to 15 Sep: no salary yet, £280 of groceries.
    const months = buildCashflowTimeline({
      historicMonths: [
        hist("2026-07", 3_000, 600),
        hist("2026-08", 3_000, 700),
        hist("2026-09", 0, 280),
      ],
      items,
      horizonMonths: 1,
      today: "2026-09",
      todayDate: "2026-09-15",
    });
    const sep = months.find((m) => m.month === "2026-09");
    const oct = months.find((m) => m.month === "2026-10");
    // Statement month: planned spikes are dropped, so the forecast is run-rate only
    // and half of it (−£300 of the month's £2,400) was due by the 15th.
    expect(sep?.impact).toBe(-280 - -300);
    // Typical ignores the running month: (2,400 + 2,300) / 2, not dragged down by −280.
    expect(oct?.impact).toBe(Math.round((2_400 - 2_350) * 100) / 100);
  });

  it("treats a missing August statement as no change when walking back", () => {
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 7200, 4000)],
      items: [],
      horizonMonths: 1,
      today: "2026-08",
      savingsBaseline: 10_000,
    });
    const jul = months.find((m) => m.month === "2026-07");
    const aug = months.find((m) => m.month === "2026-08");
    expect(aug?.overallTotal).toBe(10_000);
    expect(jul?.overallTotal).toBe(10_000);
    expect(jul?.historic?.net).toBe(3200);
  });

  it("does not invent cash history when the savings figure is missing", () => {
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 7200, 4000)],
      items: [],
      horizonMonths: 1,
      today: "2026-08",
    });
    expect(months.every((m) => m.overallTotal == null)).toBe(true);
    const none = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 7200, 4000)],
      items: [],
      horizonMonths: 1,
      today: "2026-08",
      savingsBaseline: null,
    });
    expect(none.every((m) => m.overallTotal == null)).toBe(true);
  });

  it("still walks from a known-zero baseline", () => {
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-07", 1000, 0), hist("2026-08", 400, 0)],
      items: [],
      horizonMonths: 1,
      today: "2026-08",
      savingsBaseline: 0,
    });
    expect(months.find((m) => m.month === "2026-08")?.overallTotal).toBe(0);
    expect(months.find((m) => m.month === "2026-07")?.overallTotal).toBe(-400);
  });

  it("drops planned spikes from a month that already has statement actuals", () => {
    const items = [
      {
        id: "x",
        label: "Holiday",
        kind: "discretionary" as const,
        amount: 1000,
        cadence: "once" as const,
        whenMonth: "2026-12",
        person: "joint" as const,
        notes: "2026-12-01",
      },
    ];
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-12", 2000, 800)],
      items,
      horizonMonths: 0,
      today: "2026-12",
    });
    const dec = months.find((m) => m.month === "2026-12");
    expect(dec?.historic?.spend).toBe(800);
    expect(dec?.forecast?.scheduledExpense).toBe(0);
    expect(plannedEventsForMonth(items, "2026-12", new Set(["2026-12"]))).toEqual(
      [],
    );
  });

  it("keeps the rest of the month's plan when the statement stops on the 2nd", () => {
    const items: CashflowItem[] = [
      {
        id: "salary",
        label: "Salary",
        kind: "income",
        amount: 3_000,
        cadence: "monthly",
        person: "alex",
        notes: `${RECURRING_NOTE} · key=salary · around the 15th · 6 hits`,
      },
      {
        id: "mortgage",
        label: "Mortgage",
        kind: "bill",
        amount: 1_000,
        cadence: "monthly",
        person: "joint",
        notes: `${RECURRING_NOTE} · key=mortgage · around the 1st · 6 hits`,
      },
      {
        id: "holiday",
        label: "Holiday balance",
        kind: "discretionary",
        amount: 500,
        cadence: "once",
        whenMonth: "2026-09",
        person: "joint",
        notes: "2026-09-20",
      },
    ];
    const sepRow: HistoricMonthRow = {
      ...hist("2026-09", 0, 1_000),
      lastDate: "2026-09-02",
    };
    const months = buildCashflowTimeline({
      historicMonths: [hist("2026-08", 3_000, 1_000), sepRow],
      items,
      horizonMonths: 1,
      today: "2026-09",
      todayDate: "2026-09-10",
      savingsBaseline: 5_000,
      savingsAsOf: "2026-09-02",
    });
    const sep = months.find((m) => m.month === "2026-09")!;
    const oct = months.find((m) => m.month === "2026-10")!;
    // The once-off due on the 20th is still ahead, so it stays in the forecast.
    expect(sep.forecast?.scheduledExpense).toBe(500);
    // Nothing planned was missed by the 2nd (mortgage landed and is in actuals).
    expect(sep.impact).toBe(0);
    // End of Sep = £5,000 on the 2nd + salary on the 15th − holiday on the 20th.
    expect(sep.overallTotal).toBe(5_000 + 3_000 - 500);
    expect(oct.overallTotal).toBe(5_000 + 3_000 - 500 + 2_000);
    const grid = plannedEventsForMonth(items, "2026-09", new Set(["2026-09"]), "2026-09-02");
    expect(grid.map((e) => [e.id, e.day])).toEqual([
      ["holiday", 20],
      ["salary", 15],
    ]);
  });

  it("walks overall cash through transfer credits so past months do not inflate", () => {
    const months = buildCashflowTimeline({
      historicMonths: [
        hist("2026-07", 200, 4_000, { transferIn: 15_000 }),
        hist("2026-08", 300, 4_500, { transferIn: 15_000 }),
        hist("2026-09", 330, 4_500, { transferIn: 15_000 }),
      ],
      items: [],
      horizonMonths: 0,
      today: "2026-09",
      todayDate: "2026-09-16",
      savingsBaseline: 17_000,
      savingsAsOf: "2026-09-16",
    });
    const jul = months.find((m) => m.month === "2026-07")!;
    const aug = months.find((m) => m.month === "2026-08")!;
    const sep = months.find((m) => m.month === "2026-09")!;
    expect(sep.historic?.cashDelta).toBe(330 - 4_500 + 15_000);
    expect(sep.historic?.net).toBe(330 - 4_500);
    // Today’s cash already includes this month’s transfer credit.
    expect(sep.overallTotal).toBe(17_000);
    // Walking back subtracts cash movement, not operating net alone.
    expect(aug.overallTotal).toBe(17_000 - (330 - 4_500 + 15_000));
    expect(jul.overallTotal).toBe(
      (aug.overallTotal ?? 0) - (300 - 4_500 + 15_000),
    );
    expect(aug.overallTotal).toBeLessThan(17_000);
    expect(jul.overallTotal).toBeLessThan(aug.overallTotal ?? 0);
  });

  it("anchors a typed cash figure on its day, not on a later import", () => {
    const months = buildCashflowTimeline({
      historicMonths: [
        hist("2026-08", 1_000, 400),
        hist("2026-09", 200, 100),
      ],
      items: [],
      horizonMonths: 0,
      today: "2026-09",
      todayDate: "2026-09-16",
      savingsBaseline: 8_000,
      savingsAsOf: "2026-08-31",
    });
    expect(months.find((m) => m.month === "2026-08")?.overallTotal).toBe(8_000);
    expect(months.find((m) => m.month === "2026-09")?.overallTotal).toBe(
      8_000 + 100,
    );
  });
});

describe("plannedMonthTotals", () => {
  const items: CashflowItem[] = [
    // Dated monthly salary plan, not yet matched to a bank row.
    { id: "sal", label: "Salary", kind: "income", amount: 1650, cadence: "monthly", whenMonth: "2026-11", person: "joint" },
    // Rent that already arrived: the bank row superseded this month's plan.
    { id: "rent", label: "Rent", kind: "income", amount: 1250, cadence: "monthly", whenMonth: "2026-10", person: "joint", supersededMonths: ["2026-10", "2026-11"] },
    // One-off income next month only.
    { id: "bonus", label: "Bonus", kind: "income", amount: 15000, cadence: "once", whenMonth: "2026-12", person: "joint" },
    // Mortgage plan matched to a bank payment, which is already a bank-auto line.
    { id: "mtgPlan", label: "Mortgage plan", kind: "bill", amount: 650, cadence: "monthly", whenMonth: "2026-09", person: "joint", supersededMonths: ["2026-11"] },
    { id: "mtgBank", label: "MTG", kind: "bill", amount: 671.78, cadence: "monthly", person: "joint", notes: `${RECURRING_NOTE} · key=mtg|out|monthly` },
    // Dated bill still to pay this month.
    { id: "nanny", label: "Nanny", kind: "bill", amount: 935, cadence: "monthly", whenMonth: "2026-08", person: "joint" },
    { id: "coffee", label: "Coffee", kind: "discretionary", amount: 20, cadence: "monthly", person: "joint" },
  ];

  it("counts dated income plans, including income that already landed", () => {
    const t = plannedMonthTotals(items, "2026-11");
    expect(t.income).toBe(1650 + 1250);
  });

  it("skips a matched bill so its bank-auto twin is not counted twice", () => {
    const t = plannedMonthTotals(items, "2026-11");
    expect(t.essentials).toBe(671.78 + 935);
    expect(t.discretionary).toBe(20);
    expect(t.net).toBe(Math.round((2900 - 671.78 - 935 - 20) * 100) / 100);
  });

  it("adds one-offs only in their own month", () => {
    expect(plannedMonthTotals(items, "2026-12").income).toBe(1650 + 1250 + 15000);
  });
});
