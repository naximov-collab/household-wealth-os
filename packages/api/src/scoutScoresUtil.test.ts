import { describe, expect, it } from "vitest";
import {
  barsAreFresh,
  compactOverlayForD1,
  latestScoredSessionDay,
  latestUsCashSessionDay,
  marketFor,
  sessionDayFor,
  trimToSession,
  mergeOverlays,
  overlayCoversLatestSession,
  followupPlan,
  parseArgs,
  publishErrorLine,
  sqlUpsertScores,
} from "../../../scripts/lib/scout-scores-util.mjs";

describe("scout-scores helpers", () => {
  it("parses CLI flags", () => {
    const a = parseArgs([
      "--if-stale",
      "--skip-publish",
      "--publish-only",
      "--limit=12",
      "--concurrency=3",
    ]);
    expect(a.ifStale).toBe(true);
    expect(a.skipPublish).toBe(true);
    expect(a.publishOnly).toBe(true);
    expect(a.limit).toBe(12);
    expect(a.concurrency).toBe(3);
    expect(a.skipBrief).toBe(false);
    expect(parseArgs(["--skip-brief"]).skipBrief).toBe(true);
  });

  it("reruns the full 12-month check before the quiet brief", () => {
    expect(followupPlan({ limit: 0 })).toEqual({
      backtest: ["--all"],
      brief: ["--silent", "--plain"],
      candle: ["--silent", "--plain"],
    });
    expect(followupPlan({ limit: 0, skipPublish: true, local: true })).toEqual({
      backtest: ["--all"],
      brief: ["--silent", "--plain", "--skip-publish", "--local"],
      candle: ["--silent", "--plain", "--skip-publish", "--local"],
    });
    expect(followupPlan({ limit: 3, skipPublish: true }).backtest).toBeNull();
    expect(followupPlan({ limit: 3, skipPublish: true }).brief).toContain("--limit=3");
    const limited = followupPlan({ limit: 3, skipPublish: true });
    expect(limited.candle).toContain("--skip-publish");
    expect(limited.candle).toContain("--limit=3");
    expect(limited.candle.filter((flag) => flag === "--skip-publish")).toHaveLength(1);
  });

  it("keeps the D1 authentication line and drops the import banner", () => {
    const banner = [
      "â–² [WARNING] This process may take some time",
      "X [ERROR] A request to the Cloudflare API (/import) failed.",
      "",
      "  Authentication error [code: 10000]",
    ].join("\n");
    expect(publishErrorLine(banner)).toBe("Authentication error [code: 10000]");
    expect(publishErrorLine("wrangler exit 1")).toBe("publish failed");
  });

  it("treats a post-close weekday as a completed US session", () => {
    const fridayEve = new Date("2026-09-11T21:00:00.000Z"); // 17:00 EDT
    expect(latestUsCashSessionDay(fridayEve)).toBe("2026-09-11");
    const saturday = new Date("2026-09-12T15:00:00.000Z");
    expect(latestUsCashSessionDay(saturday)).toBe("2026-09-11");
    const mondayMorning = new Date("2026-09-14T12:00:00.000Z"); // 08:00 EDT
    expect(latestUsCashSessionDay(mondayMorning)).toBe("2026-09-11");
    const fridayMorning = new Date("2026-09-11T14:00:00.000Z"); // 10:00 EDT
    expect(latestUsCashSessionDay(fridayMorning)).toBe("2026-09-10");
  });

  it("skips when the overlay already covers 80% of the latest session", () => {
    const items = Object.fromEntries(
      Array.from({ length: 80 }, (_, i) => [`S${i}`, { rsi: 50 }]),
    );
    const overlay = { sessionDay: "2026-09-10", items };
    expect(overlayCoversLatestSession(overlay, "2026-09-10", 100)).toBe(true);
    expect(overlayCoversLatestSession(overlay, "2026-09-11", 100)).toBe(false);
    expect(overlayCoversLatestSession(overlay, "2026-09-10", 200)).toBe(false);
  });

  it("merges new scores over the previous overlay", () => {
    const merged = mergeOverlays(
      {
        asOf: "old",
        sessionDay: "2026-09-09",
        items: {
          AAPL: { rsi: 40, drawdownFromHigh: 0.1, momentum: 0.4 },
          MSFT: { rsi: 55, drawdownFromHigh: 0.05, momentum: 0.6 },
        },
      },
      {
        asOf: "new",
        sessionDay: "2026-09-10",
        items: { AAPL: { rsi: 42, drawdownFromHigh: 0.12, momentum: 0.41 } },
      },
    );
    expect(merged.sessionDay).toBe("2026-09-10");
    expect(merged.items.AAPL).toEqual({
      rsi: 42,
      drawdownFromHigh: 0.12,
      momentum: 0.41,
    });
    expect(merged.items.MSFT?.rsi).toBe(55);
  });

  it("keeps cached bars when the last candle is on the session day", () => {
    expect(
      barsAreFresh({ lastDay: "2026-09-10", bars: [["2026-09-10", 1, 1, 1, 1, 1]] }, "2026-09-10"),
    ).toBe(true);
    expect(barsAreFresh({ lastDay: "2026-09-09", bars: [["2026-09-09", 1, 1, 1, 1, 1]] }, "2026-09-10")).toBe(
      false,
    );
  });

  it("builds a single-row D1 upsert without breaking JSON quotes", () => {
    const sql = sqlUpsertScores({
      asOf: "2026-09-10T21:20:00.000Z",
      sessionDay: "2026-09-10",
      items: { "BRK-B": { rsi: 50, drawdownFromHigh: 0.1, momentum: 0.5 } },
    });
    expect(sql).toContain("INSERT INTO scout_tape_scores");
    expect(sql).toContain("ON CONFLICT(id) DO UPDATE");
    expect(sql).toContain("BRK-B");
    expect(sql).not.toContain("';");
  });

  it("compacts overlay JSON so the D1 statement stays under 100 KB", () => {
    const items = Object.fromEntries(
      Array.from({ length: 1200 }, (_, i) => [
        `SYM${i}`,
        {
          rsi: 58.93762520394828,
          drawdownFromHigh: 0.052239021439446205,
          momentum: 0.7420749279538905,
          lastDay: "2026-09-10",
          lastClose: 178.4567,
        },
      ]),
    );
    const overlay = {
      asOf: "2026-09-11T05:07:32.278Z",
      sessionDay: "2026-09-10",
      items,
    };
    const compact = compactOverlayForD1(overlay);
    expect(compact.items.SYM0).toEqual({
      r: 58.9,
      d: 0.0522,
      m: 0.7421,
      c: 178.46,
    });
    expect(compact.items.SYM0).not.toHaveProperty("lastDay");
    expect(compact.items.SYM0).not.toHaveProperty("lastClose");
    const sql = sqlUpsertScores(overlay);
    expect(sql.length).toBeLessThan(100_000);
    expect(JSON.stringify(overlay).length).toBeGreaterThan(100_000);
  });

  it("adds sparse session-fact keys only when that session was published", () => {
    const base = {
      rsi: 58.94,
      drawdownFromHigh: 0.05224,
      momentum: 0.74207,
      lastClose: 178.456,
      lastDay: "2026-09-18",
    };
    const withFacts = compactOverlayForD1({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        PASS: {
          ...base,
          rangePosition: 0.8754,
          volumeVsMedian: 2.456,
          tightRange: 0.4821,
          signalScore: 3.44,
        },
        MISS: { ...base },
      },
    });
    expect(withFacts.items.PASS).toMatchObject({
      r: 58.9,
      d: 0.0522,
      m: 0.7421,
      c: 178.46,
      p: 0.88,
      x: 2.46,
      t: 0.48,
      s: 3.4,
    });
    expect(withFacts.items.MISS).not.toHaveProperty("p");
    expect(withFacts.items.MISS).not.toHaveProperty("x");
    expect(withFacts.items.MISS).not.toHaveProperty("t");

    const noSession = compactOverlayForD1({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "",
      items: {
        PASS: {
          ...base,
          rangePosition: 0.9,
          volumeVsMedian: 3,
          tightRange: 0.4,
        },
      },
    });
    expect(noSession.items.PASS).not.toHaveProperty("p");
    expect(noSession.items.PASS).not.toHaveProperty("t");
    expect(noSession.items.PASS).not.toHaveProperty("s");
  });

  it("drops carried session facts when the overlay moves to a new session", () => {
    const merged = mergeOverlays(
      {
        asOf: "old",
        sessionDay: "2026-09-17",
        items: {
          KEEP: {
            rsi: 40,
            rangePosition: 0.9,
            volumeVsMedian: 3,
            tightRange: 0.4,
          },
        },
      },
      {
        asOf: "new",
        sessionDay: "2026-09-18",
        items: {
          FRESH: {
            rsi: 42,
            rangePosition: 0.8,
            volumeVsMedian: 2.2,
            tightRange: 0.5,
          },
        },
      },
    );
    expect(merged.items.KEEP).toEqual({ rsi: 40 });
    expect(merged.items.FRESH.rangePosition).toBe(0.8);
  });

  it("stays under the D1 cap when a few names carry session facts", () => {
    const items = Object.fromEntries(
      Array.from({ length: 1200 }, (_, i) => [
        `SYM${i}`,
        {
          rsi: 58.93762520394828,
          drawdownFromHigh: 0.052239021439446205,
          momentum: 0.7420749279538905,
          lastDay: "2026-09-18",
          lastClose: 178.4567,
          ...(i < 80
            ? {
                rangePosition: 0.91,
                volumeVsMedian: 2.4,
                tightRange: 0.45,
                signalScore: 3.4,
              }
            : {}),
        },
      ]),
    );
    const sql = sqlUpsertScores({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items,
    });
    expect(sql.length).toBeLessThan(100_000);
    expect(sql).toContain('"p":0.91');
    expect(sql).toContain('"t":0.45');
  });

  it("publishes a filing score without a tape fact, and drops carried filings", () => {
    const compact = compactOverlayForD1({
      asOf: "2026-09-21T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        BUY: {
          rsi: 48,
          form4FileDate: "2026-09-15",
          form4BuyerCount: 1,
          form4PurchaseCount: 1,
          signalScore: 1,
        },
        NEW: {
          new13f: [{ manager: "BRK", filed: "2026-08-14", period: "2026-06-30" }],
          signalScore: 1,
        },
        JUNK: {
          form4FileDate: "2026-09-15",
          form4BuyerCount: 0,
          form4PurchaseCount: 1,
          signalScore: 1,
        },
      },
    });
    expect(compact.items.BUY).toMatchObject({ r: 48, f: "2026-09-15", b: 1, q: 1, s: 1 });
    expect(compact.items.BUY).not.toHaveProperty("p");
    expect(compact.items.BUY).not.toHaveProperty("h");
    expect(compact.items.NEW).toBeUndefined();
    expect(compact.items.JUNK).toBeUndefined();

    const merged = mergeOverlays(
      {
        asOf: "old",
        sessionDay: "2026-09-18",
        items: {
          KEEP: {
            rsi: 40,
            form4FileDate: "2026-09-01",
            form4BuyerCount: 2,
            form4PurchaseCount: 2,
            new13f: [{ manager: "ARK", filed: "2026-08-14", period: "2026-06-30" }],
            signalScore: 4,
          },
        },
      },
      {
        asOf: "new",
        sessionDay: "2026-09-18",
        items: {},
      },
    );
    expect(merged.items.KEEP).toEqual({ rsi: 40, signalScore: 4 });
  });

  it("keeps lastClose when drawdown and momentum are unknown", () => {
    const compact = compactOverlayForD1({
      asOf: "2026-09-18T22:00:00.000Z",
      sessionDay: "2026-09-18",
      items: {
        IPO: { rsi: null, drawdownFromHigh: null, momentum: null, lastClose: 12.5 },
      },
    });
    expect(compact.items.IPO).toEqual({ c: 12.5 });
  });
});

describe("per-market session day", () => {
  // Thursday 26 Nov 2026 is Thanksgiving: US closed, London and Paris open.
  const thanksgivingEvening = new Date("2026-11-26T22:30:00Z");
  const thursdayMorningUk = new Date("2026-11-26T09:00:00Z");

  it("knows which market a code trades on", () => {
    expect(marketFor("TSLA")?.id).toBe("US");
    expect(marketFor("OCDO.L")?.id).toBe("UK");
    expect(marketFor("WKL.AS")?.id).toBe("EU");
    expect(marketFor("7203.T")?.id).toBe("JP");
    expect(marketFor("BTC-GBP")).toBeNull();
  });

  it("skips a US holiday but keeps the European session", () => {
    expect(latestUsCashSessionDay(thanksgivingEvening)).toBe("2026-11-25");
    expect(sessionDayFor("TSLA", thanksgivingEvening)).toBe("2026-11-25");
    expect(sessionDayFor("OCDO.L", thanksgivingEvening)).toBe("2026-11-26");
    expect(sessionDayFor("WKL.AS", thanksgivingEvening)).toBe("2026-11-26");
  });

  it("does not count today before the market has closed", () => {
    expect(sessionDayFor("OCDO.L", thursdayMorningUk)).toBe("2026-11-25");
    expect(sessionDayFor("WKL.AS", thursdayMorningUk)).toBe("2026-11-25");
  });

  it("uses the last finished UTC day for coins", () => {
    expect(sessionDayFor("BTC-GBP", thursdayMorningUk)).toBe("2026-11-25");
  });

  it("drops a still-trading bar and keeps finished ones", () => {
    const bars = [
      ["2026-11-24", 1, 1, 1, 1, 1],
      ["2026-11-25", 1, 1, 1, 1, 1],
      ["2026-11-26", 1, 1, 1, 1, 1],
    ];
    expect(trimToSession(bars, "2026-11-25").map((b) => b[0])).toEqual(["2026-11-24", "2026-11-25"]);
    expect(trimToSession(bars, "2026-11-26")).toBe(bars);
  });
});

describe("latestScoredSessionDay", () => {
  it("moves on when London and Paris traded on a US holiday", () => {
    expect(latestScoredSessionDay(new Date("2026-11-26T22:30:00Z"))).toBe("2026-11-26");
    expect(latestScoredSessionDay(new Date("2026-11-27T07:15:00Z"))).toBe("2026-11-26");
  });
  it("is the US day once Wall Street has closed after Europe", () => {
    expect(latestScoredSessionDay(new Date("2026-11-25T22:30:00Z"))).toBe("2026-11-25");
  });
});
