import { describe, expect, it } from "vitest";
import {
  allocationFromAmounts,
  buildBenchmarkCurve,
  buildEquityCurveFromTransactions,
  buildPerformanceReport,
  cashflowsFromTransactions,
  excludedSalesFor,
  constantGrowthPriceFn,
  contributionAnalysis,
  maxDrawdownFromCurve,
  modifiedDietz,
  timeWeightedReturn,
  tradeToInvestorCash,
  xirr,
} from "../src/performance.js";
import type { RawTransaction } from "../src/types.js";

describe("tradeToInvestorCash", () => {
  it("buys are negative and sells positive regardless of file sign", () => {
    expect(tradeToInvestorCash("BUY", 1000)).toBe(-1000);
    expect(tradeToInvestorCash("BUY", -1000)).toBe(-1000);
    expect(tradeToInvestorCash("SELL", 500)).toBe(500);
    expect(tradeToInvestorCash("SELL", -500)).toBe(500);
  });
});

describe("xirr", () => {
  it("returns ~10% for classic annual cashflows", () => {
    // Invest 1000, get 1100 one year later → 10%
    const rate = xirr([
      { date: "2020-01-01", amount: -1000 },
      { date: "2021-01-01", amount: 1100 },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(0.1, 3);
  });

  it("returns null without both signs", () => {
    expect(xirr([{ date: "2020-01-01", amount: -100 }])).toBeNull();
    expect(
      xirr([
        { date: "2020-01-01", amount: 100 },
        { date: "2021-01-01", amount: 200 },
      ]),
    ).toBeNull();
  });

  it("solves a −50% loss instead of giving up (negative-rate region)", () => {
    // 1000 → 500 over 366 days (2020 is a leap year, 365.25-day years)
    const yf = 366 / 365.25;
    const expected = Math.pow(0.5, 1 / yf) - 1;
    const rate = xirr([
      { date: "2020-01-01", amount: -1000 },
      { date: "2021-01-01", amount: 500 },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(expected, 6);
  });

  it("solves a deep −95% loss", () => {
    const yf = 366 / 365.25;
    const expected = Math.pow(0.05, 1 / yf) - 1;
    const rate = xirr([
      { date: "2020-01-01", amount: -1000 },
      { date: "2021-01-01", amount: 50 },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(expected, 6);
  });

  it("converges on large books (NPV tolerance must scale with cash size)", () => {
    // Same 10% economics as the classic case, just in pounds a real book has
    const yf = 366 / 365.25;
    const expected = Math.pow(1.1, 1 / yf) - 1;
    const big = xirr([
      { date: "2020-01-01", amount: -1_000_000 },
      { date: "2021-01-01", amount: 1_100_000 },
    ]);
    expect(big).not.toBeNull();
    expect(big!).toBeCloseTo(expected, 6);

    // Two deposits, one terminal value: reference root by bisection ≈ 6.7879%
    const multi = xirr([
      { date: "2020-01-01", amount: -500_000 },
      { date: "2021-01-01", amount: -500_000 },
      { date: "2026-09-01", amount: 1_500_000 },
    ]);
    expect(multi).not.toBeNull();
    expect(multi!).toBeCloseTo(0.067879, 5);
  });

  it("returns null (not NaN) when every flow is on the same day", () => {
    expect(
      xirr([
        { date: "2026-09-01", amount: -1000 },
        { date: "2026-09-01", amount: 1050 },
      ]),
    ).toBeNull();
  });
});

describe("cashflowsFromTransactions", () => {
  it("builds investor flows + terminal", () => {
    const txns: RawTransaction[] = [
      {
        account: "ISA",
        tradeDate: "2022-06-01",
        settleDate: "2022-06-03",
        reference: "B123",
        description: "Foo plc",
        unitCostP: 100,
        quantity: 10,
        valueGbp: -500,
      },
      {
        account: "ISA",
        tradeDate: "2023-06-01",
        settleDate: "2023-06-03",
        reference: "S456",
        description: "Foo plc",
        unitCostP: 120,
        quantity: 5,
        valueGbp: 300,
      },
    ];
    const flows = cashflowsFromTransactions(txns, {
      date: "2024-01-01",
      amount: 400,
    });
    expect(flows[0].amount).toBe(-500);
    expect(flows[1].amount).toBe(300);
    expect(flows[2].amount).toBe(400);
    expect(flows[2].label).toBe("Terminal market value");
  });

  it("leaves out the sale of shares that arrived without a purchase", () => {
    const base = { account: "ISA", settleDate: null, unitCostP: null } as const;
    const txns: RawTransaction[] = [
      { ...base, tradeDate: "2025-01-10", reference: "B1", description: "Foo plc 10 @ 100", quantity: 10, valueGbp: -1000 },
      { ...base, tradeDate: "2026-01-26", reference: "S1", description: "NatWest Group plc 800 @ 500", quantity: 800, valueGbp: 4000 },
      // Sold 15 but the file shows 10: the extra 5 arrived without a purchase.
      { ...base, tradeDate: "2026-02-01", reference: "S2", description: "Foo plc 15 @ 120", quantity: 15, valueGbp: 1800 },
    ];
    const flows = cashflowsFromTransactions(txns, { date: "2026-03-01", amount: 0 });
    expect(flows.find((f) => f.label.includes("NatWest"))).toBeUndefined();
    const foo = flows.find((f) => f.date === "2026-02-01");
    expect(foo?.amount).toBeCloseTo(1200, 6);
  });

  it("works out left-out sales per person when two books are merged", () => {
    const base = { account: "ISA", settleDate: null, unitCostP: null } as const;
    const alex: RawTransaction[] = [
      { ...base, tradeDate: "2025-01-10", reference: "B10", description: "Foo plc 10 @ 100", quantity: 10, valueGbp: -1000 },
    ];
    const sam: RawTransaction[] = [
      // Sam never bought Foo: these shares arrived without a purchase.
      { ...base, tradeDate: "2026-01-26", reference: "S20", description: "Foo plc 5 @ 120", quantity: 5, valueGbp: 600 },
    ];
    const merged = [...alex, ...sam];
    const naive = cashflowsFromTransactions(merged, { date: "2026-03-01", amount: 0 });
    expect(naive.some((f) => f.date === "2026-01-26"), "one pool for both people hides it").toBe(true);
    const perPerson = [...excludedSalesFor(alex), ...excludedSalesFor(sam)];
    const flows = cashflowsFromTransactions(merged, { date: "2026-03-01", amount: 0 }, perPerson);
    expect(flows.some((f) => f.date === "2026-01-26")).toBe(false);
    expect(flows.find((f) => f.date === "2025-01-10")?.amount).toBe(-1000);
  });

  it("includes corporate cash the cost-basis engine books (IPO fee in, takeover out)", () => {
    const base = { account: "ISA", settleDate: null, unitCostP: null } as const;
    const txns: RawTransaction[] = [
      { ...base, tradeDate: "2026-06-12", reference: "B1", description: "SpaceX USD0.001 A 180 @ 12515.64", quantity: 180, valueGbp: -22696.74 },
      { ...base, tradeDate: "2026-06-12", reference: "NSPCXIPOIP", description: "SpaceX IPO", quantity: null, valueGbp: -1207.83 },
      { ...base, tradeDate: "2023-06-13", reference: "B2", description: "Activision Blizzard Inc 20 @ 6395.3", quantity: 20, valueGbp: -1303.8 },
    ];
    const flows = cashflowsFromTransactions(txns, { date: "2026-09-01", amount: 50_000 });
    const ipo = flows.find((f) => f.date === "2026-06-12" && Math.abs(f.amount + 1207.83) < 1e-9);
    expect(ipo, "IPO fee is money the investor paid in").toBeTruthy();
    const tko = flows.find((f) => f.date === "2023-10-17");
    expect(tko, "takeover cash is money paid out").toBeTruthy();
    expect(tko!.amount).toBeCloseTo(1546.9, 6);
    const external = flows.filter((f) => f.label !== "Terminal market value");
    expect(external.reduce((s, f) => s + f.amount, 0)).toBeCloseTo(
      -22696.74 - 1207.83 - 1303.8 + 1546.9,
      6,
    );
  });
});

describe("contributionAnalysis", () => {
  it("ranks by total contribution and weights MV", () => {
    const rows = contributionAnalysis([
      {
        key: "a",
        label: "A",
        account: "ISA",
        realizedPnl: 100,
        heldCost: 1000,
        marketValue: 1200,
      },
      {
        key: "b",
        label: "B",
        account: "SIPP",
        realizedPnl: -50,
        heldCost: 500,
        marketValue: 400,
      },
    ]);
    expect(rows[0].key).toBe("a");
    expect(rows[0].unrealisedPnl).toBeCloseTo(200);
    expect(rows[0].totalContribution).toBeCloseTo(300);
    expect(rows[0].weight + rows[1].weight).toBeCloseTo(1);
  });
});

describe("allocationFromAmounts", () => {
  it("ignores non-positive and normalises weights", () => {
    const a = allocationFromAmounts([
      { key: "x", label: "X", amount: 75 },
      { key: "y", label: "Y", amount: 25 },
      { key: "z", label: "Z", amount: 0 },
    ]);
    expect(a).toHaveLength(2);
    expect(a[0].weight).toBeCloseTo(0.75);
  });
});

describe("timeWeightedReturn + equity curve", () => {
  it("is ~0% when marks flat and only cash flows", () => {
    const txns: RawTransaction[] = [
      {
        account: "ISA",
        tradeDate: "2020-01-01",
        settleDate: "2020-01-03",
        reference: "B1",
        description: "Foo plc",
        unitCostP: 100,
        quantity: 100,
        valueGbp: -1000,
      },
      {
        account: "ISA",
        tradeDate: "2021-01-01",
        settleDate: "2021-01-05",
        reference: "B2",
        description: "Foo plc",
        unitCostP: 100,
        quantity: 100,
        valueGbp: -1000,
      },
    ];
    const { points } = buildEquityCurveFromTransactions(txns, {
      asOf: "2021-01-01",
      marksGbpPerShare: { "Foo plc": 10 },
      terminalMarketValue: 2000,
    });
    const twr = timeWeightedReturn(points);
    expect(twr.totalReturn).not.toBeNull();
    // Flat marks → near-zero TWR
    expect(Math.abs(twr.totalReturn!)).toBeLessThan(0.02);
  });

  it("captures gain when terminal mark rises with no intermediate CF", () => {
    // One buy, then asOf later with higher MV and no extra cash → one sub-period
    const points = [
      { date: "2020-01-01", marketValue: 1000, heldCost: 1000, externalCash: -1000 },
      { date: "2021-01-01", marketValue: 1100, heldCost: 1000, externalCash: 0 },
    ];
    const twr = timeWeightedReturn(points);
    expect(twr.totalReturn).toBeCloseTo(0.1, 5);
    expect(twr.annualized).toBeCloseTo(0.1, 2);
  });
});

describe("equity curve applies the same corporate actions as the cost-basis engine", () => {
  function tx(
    p: Partial<RawTransaction> & Pick<RawTransaction, "tradeDate" | "reference" | "description">,
  ): RawTransaction {
    return {
      account: "ISA",
      settleDate: p.tradeDate,
      unitCostP: null,
      quantity: 0,
      valueGbp: 0,
      ...p,
    };
  }

  it("values pre-split Tesla shares at today's post-split mark (×5 in 2020, ×3 in 2022)", () => {
    const txns = [
      tx({ tradeDate: "2020-05-20", reference: "B1", description: "Tesla Inc 2 @ 66661.23", quantity: 2, valueGbp: -1358.5 }),
      tx({ tradeDate: "2023-01-03", reference: "B2", description: "Tesla Inc 1 @ 30000", quantity: 1, valueGbp: -300 }),
    ];
    const mark = 280; // £/share today (post both splits)
    const { points } = buildEquityCurveFromTransactions(txns, {
      asOf: "2026-09-01",
      marksGbpPerShare: { "Tesla Inc": mark },
    });
    // 2 shares → 10 → 30, plus 1 bought post-split = 31 shares today
    const last = points[points.length - 1];
    expect(last.marketValue).toBeCloseTo(31 * mark, 6);
    // First point: 2 pre-split shares are worth 30 of today's shares
    expect(points[0].marketValue).toBeCloseTo(30 * mark, 6);
    // No spurious 15× jump anywhere on the path
    const twr = timeWeightedReturn(points);
    expect(Math.abs(twr.totalReturn!)).toBeLessThan(0.05);
  });

  it("closes a position sold in full after a 1-for-10 reverse split (no phantom shares)", () => {
    const txns = [
      tx({ tradeDate: "2024-08-16", reference: "B1", description: "Sirius XM Holdings Inc 1050 @ 235.76", quantity: 1050, valueGbp: -2512.18 }),
      tx({ tradeDate: "2025-07-14", reference: "S1", description: "Sirius XM Holdings Inc 105 @ 1795.77", quantity: 105, valueGbp: 1796 }),
    ];
    const { points } = buildEquityCurveFromTransactions(txns, { asOf: "2026-09-01" });
    expect(points[points.length - 1].marketValue).toBeCloseTo(0, 6);
    const twr = timeWeightedReturn(points);
    // Whole-book loss: paid 2512.18, got 1796 back
    expect(twr.totalReturn!).toBeCloseTo(1796 / 2512.18 - 1, 6);
  });

  it("books takeover cash as an external outflow and removes the shares", () => {
    const txns = [
      tx({ tradeDate: "2023-06-13", reference: "B1", description: "Activision Blizzard Inc 20 @ 6395.3", quantity: 20, valueGbp: -1303.8 }),
    ];
    const { points } = buildEquityCurveFromTransactions(txns, { asOf: "2026-09-01" });
    const tko = points.find((p) => p.date === "2023-10-17");
    expect(tko).toBeTruthy();
    expect(tko!.externalCash).toBeCloseTo(1546.9, 6);
    expect(tko!.marketValue).toBeCloseTo(0, 6);
    expect(points[points.length - 1].marketValue).toBeCloseTo(0, 6);
    const twr = timeWeightedReturn(points);
    expect(twr.totalReturn!).toBeCloseTo(1546.9 / 1303.8 - 1, 6);
  });
});

describe("maxDrawdownFromCurve", () => {
  it("finds peak-to-trough", () => {
    const dd = maxDrawdownFromCurve([
      { date: "2020-01-01", marketValue: 100, heldCost: 100, externalCash: -100 },
      { date: "2020-06-01", marketValue: 150, heldCost: 100, externalCash: 0 },
      { date: "2020-12-01", marketValue: 90, heldCost: 100, externalCash: 0 },
      { date: "2021-06-01", marketValue: 120, heldCost: 100, externalCash: 0 },
    ]);
    expect(dd.maxDrawdown).toBeCloseTo(90 / 150 - 1, 5);
    expect(dd.peakDate).toBe("2020-06-01");
    expect(dd.troughDate).toBe("2020-12-01");
  });

  it("a withdrawal at flat prices is not a drawdown", () => {
    // Sell half the book (cash out +500) with no price move → 0% drawdown
    const dd = maxDrawdownFromCurve([
      { date: "2020-01-01", marketValue: 1000, heldCost: 1000, externalCash: -1000 },
      { date: "2020-06-01", marketValue: 500, heldCost: 500, externalCash: 500 },
      { date: "2021-01-01", marketValue: 500, heldCost: 500, externalCash: 0 },
    ]);
    expect(dd.maxDrawdown).toBeCloseTo(0, 6);
    expect(dd.series.every((p) => Math.abs(p.drawdown) < 1e-9)).toBe(true);
  });

  it("a deposit does not mask a real loss, and a real loss after a withdrawal is measured", () => {
    // 1000 → 800 (−20%), then top up 1000 (MV 1800), then sell 900 (MV 900) with no move
    const dd = maxDrawdownFromCurve([
      { date: "2020-01-01", marketValue: 1000, heldCost: 1000, externalCash: -1000 },
      { date: "2020-03-01", marketValue: 800, heldCost: 1000, externalCash: 0 },
      { date: "2020-06-01", marketValue: 1800, heldCost: 2000, externalCash: -1000 },
      { date: "2020-09-01", marketValue: 900, heldCost: 1000, externalCash: 900 },
    ]);
    expect(dd.maxDrawdown).toBeCloseTo(-0.2, 6);
    expect(dd.peakDate).toBe("2020-01-01");
    expect(dd.troughDate).toBe("2020-03-01");
  });
});

describe("modifiedDietz", () => {
  it("matches simple case with mid-period contribution", () => {
    // BMV 100, +50 mid, EMV 180 → gain 30 on avg capital
    const md = modifiedDietz({
      beginValue: 100,
      endValue: 180,
      beginDate: "2020-01-01",
      endDate: "2020-12-31",
      externalCashflows: [{ date: "2020-07-01", amount: -50 }],
    });
    expect(md.periodReturn).not.toBeNull();
    // CF portfolio +50, weighted ~0.5 → denom 100+25=125, num 180-100-50=30 → 0.24
    expect(md.periodReturn!).toBeCloseTo(0.24, 2);
  });
});

describe("buildPerformanceReport — Modified Dietz on the synthetic curve", () => {
  it("does not double count the opening buy (curve starts post-flow)", () => {
    // 1000 in, worth 1100 a year later, nothing else → Dietz must be ≈ +10%
    const report = buildPerformanceReport({
      asOf: "2021-01-01",
      cashflows: [
        { date: "2020-01-01", amount: -1000, label: "BUY Foo" },
        { date: "2021-01-01", amount: 1100, label: "Terminal market value" },
      ],
      openRows: [
        {
          key: "ISA|Foo",
          label: "Foo",
          account: "ISA",
          realizedPnl: 0,
          heldCost: 1000,
          marketValue: 1100,
        },
      ],
      allRealizedPnl: 0,
      equityCurve: [
        { date: "2020-01-01", marketValue: 1000, heldCost: 1000, externalCash: -1000 },
        { date: "2021-01-01", marketValue: 1100, heldCost: 1000, externalCash: 0 },
      ],
    });
    expect(report.modifiedDietz).not.toBeNull();
    expect(report.modifiedDietz!).toBeCloseTo(0.1, 4);
    expect(report.modifiedDietzAnnual!).toBeCloseTo(0.1, 2);
    // Sanity: XIRR and TWR agree on this one-flow book
    expect(report.xirrAnnual!).toBeCloseTo(0.1, 2);
    expect(report.twrTotal!).toBeCloseTo(0.1, 4);
  });
});

describe("buildBenchmarkCurve", () => {
  it("invests buys into constant-growth index", () => {
    const priceOn = constantGrowthPriceFn("2020-01-01", 0.1);
    const curve = buildBenchmarkCurve(
      [
        { date: "2020-01-01", amount: -1000 },
        { date: "2021-01-01", amount: -1000 },
      ],
      { asOf: "2022-01-01", priceOn },
    );
    const last = curve[curve.length - 1];
    expect(last.marketValue).toBeGreaterThan(2000);
    // Rough: 1000 grown 2y at 10% + 1000 grown 1y at 10% ≈ 1210+1100=2310
    expect(last.marketValue).toBeCloseTo(2310, -1);
  });
});
