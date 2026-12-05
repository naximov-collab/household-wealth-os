import { describe, expect, it } from "vitest";
import { list13fFilings } from "../../../scripts/lib/sec-filings.mjs";
import {
  applyFilingFacts,
  decide13fPublish,
  filingAsOfFresh,
  firstTime13fContribution,
  firstTimesBetween,
  insiderContribution,
  passFirstTime13f,
  passInsider,
} from "../../../scripts/lib/scout-filing-signals.mjs";
import {
  participationContribution,
  tightRangeContribution,
} from "../../../scripts/lib/scout-tape-fields.mjs";

const universe = new Set(["AAPL", "MSFT", "NVDA"]);

describe("filing signal gates", () => {
  it("diffs consecutive 13F quarters, not a late amendment of an older one", () => {
    const submissions = {
      filings: {
        recent: {
          form: ["13F-HR", "13F-HR/A", "13F-HR", "10-K"],
          reportDate: ["2026-06-30", "2025-03-31", "2026-03-31", "2026-06-30"],
          filingDate: ["2026-08-14", "2026-08-14", "2026-05-15", "2026-08-01"],
          accessionNumber: ["new-q", "old-amend", "prior-q", "ignore"],
        },
      },
    };
    const filings = list13fFilings(submissions, 2);
    expect(filings.map((row) => row.period)).toEqual(["2026-06-30", "2026-03-31"]);
    expect(filings[0]?.accession).toBe("new-q");
  });

  it("scores a weak insider pass as 1 and a stronger cluster higher", () => {
    expect(insiderContribution(1, 1)).toBeCloseTo(1);
    expect(insiderContribution(4, 4)).toBeCloseTo(4);
    expect(insiderContribution(4, 4)).toBeGreaterThan(insiderContribution(1, 1) * 2);
    expect(firstTime13fContribution(1)).toBe(1);
    expect(firstTime13fContribution(3)).toBe(3);
  });

  it("omits a Form 4 that is missing, stale, or not an open-market buy", () => {
    const asOf = "2026-09-21";
    expect(
      passInsider(
        { symbol: "AAPL", lastFileDate: "2026-09-15", buyerCount: 1, purchaseCount: 1 },
        { asOf },
      )?.contribution,
    ).toBeCloseTo(1);
    expect(
      passInsider(
        { symbol: "AAPL", lastFileDate: "2026-08-01", buyerCount: 2, purchaseCount: 2 },
        { asOf },
      ),
    ).toBeNull();
    expect(
      passInsider(
        { symbol: "AAPL", buyerCount: 1, purchaseCount: 1 },
        { asOf },
      ),
    ).toBeNull();
    expect(
      passInsider(
        { symbol: "AAPL", lastFileDate: "2026-09-15", buyerCount: 0, purchaseCount: 2 },
        { asOf },
      ),
    ).toBeNull();
    expect(
      passInsider(
        { symbol: "AAPL", lastFileDate: "2026-09-15", buyerCount: 1, purchaseCount: 0 },
        { asOf },
      ),
    ).toBeNull();
    expect(filingAsOfFresh("2026-09-21", "2026-09-21")).toBe(true);
    expect(filingAsOfFresh("2026-09-01", "2026-09-21")).toBe(false);
    expect(filingAsOfFresh(null, "2026-09-21")).toBe(false);
  });

  it("does not call a holding new without a prior filing", () => {
    expect(
      passFirstTime13f({
        symbol: "AAPL",
        manager: "BRK",
        filed: "2026-08-14",
        period: "2026-06-30",
        hadPrior: false,
        weight: 0.1,
      }),
    ).toBeNull();
    expect(
      firstTimesBetween(null, [{ cusip: "X", symbol: "AAPL", weight: 0.2 }], {
        manager: "BRK",
        filed: "2026-08-14",
        period: "2026-06-30",
      }, universe),
    ).toEqual([]);
    expect(
      firstTimesBetween(
        { cusips: ["OLD"], symbols: ["MSFT"] },
        [
          { cusip: "OLD", symbol: "MSFT", weight: 0.2 },
          { cusip: "NEW", symbol: "AAPL", weight: 0.1 },
          { cusip: "BAD", symbol: "AAPL", weight: Number.NaN },
          { cusip: "OUT", symbol: "ZZZZ", weight: 0.1 },
        ],
        { manager: "BRK", filed: "2026-08-14", period: "2026-06-30" },
        universe,
      ).map((row) => row.symbol),
    ).toEqual(["AAPL"]);
    const first = decide13fPublish(
      null,
      {
        berkshire: {
          manager: "BRK",
          accession: "acc-1",
          filed: "2026-08-14",
          period: "2026-06-30",
          holdings: [{ cusip: "A", symbol: "AAPL", weight: 0.4 }],
          prior: null,
        },
      },
      "2026-09-21",
      universe,
    );
    expect(first.rows).toEqual([]);
    expect(first.stored.managers.berkshire.published).toBeNull();
    const withPrior = decide13fPublish(
      null,
      {
        berkshire: {
          manager: "BRK",
          accession: "acc-2",
          filed: "2026-08-14",
          period: "2026-06-30",
          holdings: [
            { cusip: "A", symbol: "AAPL", weight: 0.4 },
            { cusip: "B", symbol: "NVDA", weight: 0.1 },
          ],
          prior: { holdings: [{ cusip: "A", symbol: "AAPL", weight: 0.5 }] },
        },
      },
      "2026-09-21",
      universe,
    );
    expect(withPrior.rows.map((row) => row.symbol)).toEqual(["NVDA"]);
    const again = decide13fPublish(
      withPrior.stored,
      {
        berkshire: {
          manager: "BRK",
          accession: "acc-2",
          filed: "2026-08-14",
          period: "2026-06-30",
          holdings: [
            { cusip: "A", symbol: "AAPL", weight: 0.4 },
            { cusip: "B", symbol: "NVDA", weight: 0.1 },
          ],
          prior: null,
        },
      },
      "2026-09-22",
      universe,
    );
    expect(again.rows.map((row) => row.symbol)).toEqual(["NVDA"]);
    const stale = decide13fPublish(
      withPrior.stored,
      {
        berkshire: {
          manager: "BRK",
          accession: "acc-2",
          filed: "2026-08-14",
          period: "2026-06-30",
          holdings: [
            { cusip: "A", symbol: "AAPL", weight: 0.4 },
            { cusip: "B", symbol: "NVDA", weight: 0.1 },
          ],
          prior: null,
        },
      },
      "2026-10-05",
      universe,
    );
    expect(stale.rows).toEqual([]);
  });

  it("adds filing contributions onto the bar score and several weak passes sum", () => {
    const items = {
      AAPL: {
        rangePosition: 0.9,
        volumeVsMedian: 2.4,
        tightRange: 0.5,
        signalScore: 99,
      },
      ORPHAN: { rsi: null },
    };
    applyFilingFacts(items, {
      asOf: "2026-09-21T22:00:00.000Z",
      universe,
      insiders: [
        { symbol: "AAPL", lastFileDate: "2026-09-15", buyerCount: 1, purchaseCount: 1 },
        { symbol: "MSFT", lastFileDate: "2026-09-10", buyerCount: 1, purchaseCount: 1 },
      ],
    });
    const expected =
      participationContribution(2.4, 0.9) +
      tightRangeContribution(0.5) +
      insiderContribution(1, 1);
    expect(items.AAPL.signalScore).toBeCloseTo(Math.round(expected * 10) / 10);
    expect(items.AAPL.form4BuyerCount).toBe(1);
    expect(items.AAPL).not.toHaveProperty("new13f");
    expect(items.MSFT.signalScore).toBeCloseTo(1);
    expect(items.ORPHAN).toBeUndefined();
  });
});
