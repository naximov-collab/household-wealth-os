import { describe, expect, it } from "vitest";
import {
  applyEventOverlay,
  applyInsiderOverlay,
  applySmartMoney13fOverlay,
  applyTrustedTrustOverlay,
  bookPeerTags,
  coverageGaps,
  evaluateWatchConditions,
  filterPeersOfBook,
  filterSmartMoney13fHoldings,
  filterTrustedTrustHoldings,
  rankScoutCandidates,
  scoreScoutCandidate,
  scoreLens,
  applyScoutTape,
  participationContribution,
  scoutFieldsFromBars,
  themeWeightsFromHoldings,
  tightRangeContribution,
  type ScoutSnapshot,
} from "../src/scout.js";
import type { LookthroughFund } from "../src/lookthrough.js";

function snap(partial: Partial<ScoutSnapshot> & Pick<ScoutSnapshot, "symbol">): ScoutSnapshot {
  return {
    name: partial.name ?? partial.symbol,
    tags: [],
    growth: 0.5,
    quality: 0.5,
    drawdownFromHigh: 0.1,
    rsi: 55,
    momentum: 0.4,
    overlapsBookCluster: false,
    fillsCoverageGap: false,
    buyable: true,
    ...partial,
  };
}

describe("scoreLens", () => {
  it("scores fallen angels higher when quality is high and the drawdown is deep", () => {
    const weak = snap({
      symbol: "WEAK",
      quality: 0.8,
      drawdownFromHigh: 0.4,
      rsi: 28,
    });
    const strong = snap({
      symbol: "STRONG",
      quality: 0.8,
      drawdownFromHigh: 0.05,
      rsi: 65,
    });
    expect(scoreLens("fallen-angel", weak)).toBeGreaterThan(
      scoreLens("fallen-angel", strong),
    );
  });
});

describe("rankScoutCandidates", () => {
  it("drops unbuyable names, caps the shortlist, and penalises book overlap", () => {
    const universe = [
      snap({
        symbol: "GOOD",
        quality: 0.9,
        growth: 0.8,
        fillsCoverageGap: true,
      }),
      snap({
        symbol: "CLUSTER",
        quality: 0.9,
        growth: 0.8,
        overlapsBookCluster: true,
      }),
      snap({ symbol: "LEV", buyable: false, quality: 0.99, growth: 0.99 }),
      snap({ symbol: "MEH", quality: 0.2, growth: 0.2 }),
    ];
    const ranked = rankScoutCandidates(universe, ["quality-growth"], {
      shortlistCap: 2,
    });
    expect(ranked).toHaveLength(2);
    expect(ranked.map((r) => r.symbol)).not.toContain("LEV");
    expect(ranked[0]!.symbol).toBe("GOOD");
    expect(ranked[0]!.fitScore).toBeGreaterThan(ranked[1]!.fitScore);
  });

  it("scores a watched name with the same Fit as the shortlist, even off-cap", () => {
    const meh = snap({ symbol: "MEH", quality: 0.2, growth: 0.2 });
    const good = snap({
      symbol: "GOOD",
      quality: 0.9,
      growth: 0.8,
      fillsCoverageGap: true,
    });
    const short = rankScoutCandidates([good, meh], ["quality-growth"], {
      shortlistCap: 1,
    });
    const watched = scoreScoutCandidate(meh, ["quality-growth"]);
    expect(short).toHaveLength(1);
    expect(short[0]!.symbol).toBe("GOOD");
    expect(watched?.fitScore).toBe(
      rankScoutCandidates([meh], ["quality-growth"], { shortlistCap: 1 })[0]
        ?.fitScore,
    );
  });
});

describe("evaluateWatchConditions", () => {
  it("marks ready only when every condition is met", () => {
    const pending = evaluateWatchConditions({
      symbol: "TSLA",
      rsi: 42,
      drawdownFromHigh: 0.2,
      conditions: [
        { kind: "rsi-below", value: 35 },
        { kind: "drawdown-at-least", value: 0.3 },
      ],
    });
    expect(pending.ready).toBe(false);
    expect(pending.pending).toHaveLength(2);

    const ready = evaluateWatchConditions({
      symbol: "TSLA",
      rsi: 30,
      drawdownFromHigh: 0.35,
      conditions: [
        { kind: "rsi-below", value: 35 },
        { kind: "drawdown-at-least", value: 0.3 },
      ],
    });
    expect(ready.ready).toBe(true);
    expect(ready.met).toHaveLength(2);
  });

  it("evaluates price, earnings, and valuation conditions", () => {
    const pending = evaluateWatchConditions({
      symbol: "ASML",
      rsi: null,
      drawdownFromHigh: null,
      price: 820,
      earningsDaysUntil: 21,
      fundValScore: 0.4,
      conditions: [
        { kind: "price-below", value: 800 },
        { kind: "wait-for-earnings", value: 7 },
        { kind: "fund-val-at-least", value: 0.6 },
      ],
    });
    expect(pending.ready).toBe(false);
    expect(pending.pending).toHaveLength(3);

    const ready = evaluateWatchConditions({
      symbol: "ASML",
      rsi: null,
      drawdownFromHigh: null,
      price: 790,
      earningsDaysUntil: 3,
      fundValScore: 0.72,
      conditions: [
        { kind: "price-below", value: 800 },
        { kind: "price-above", value: 700 },
        { kind: "wait-for-earnings", value: 7 },
        { kind: "fund-val-at-least", value: 0.6 },
      ],
    });
    expect(ready.ready).toBe(true);
    expect(ready.met).toHaveLength(4);
  });
});

describe("scoutFieldsFromBars", () => {
  it("maps RSI and drawdown from a falling tape", () => {
    const bars: import("../src/tape.js").DailyBar[] = [];
    let px = 100;
    for (let i = 0; i < 260; i++) {
      const day = `2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
      px = Math.max(40, px - 0.2);
      bars.push([day, px, px + 1, px - 1, px, 1000]);
    }
    const fields = scoutFieldsFromBars(bars);
    expect(fields).toBeTruthy();
    expect(fields!.drawdownFromHigh).toBeGreaterThan(0.2);
    expect(fields!.rsi).not.toBeNull();
    expect(fields!.rsi!).toBeLessThan(50);
    expect(fields!.lastClose).toBeGreaterThan(0);
  });

  it("does not invent 15% drawdown or 0.5 momentum on short bars", () => {
    const bars: import("../src/tape.js").DailyBar[] = [];
    let px = 100;
    for (let i = 0; i < 20; i++) {
      const day = `2026-08-${String(i + 1).padStart(2, "0")}`;
      px += 1;
      bars.push([day, px, px + 1, px - 1, px, 1000]);
    }
    const fields = scoutFieldsFromBars(bars);
    expect(fields).toBeTruthy();
    expect(fields!.rsi).not.toBeNull();
    expect(fields!.lastClose).toBe(px);
    expect(fields!.drawdownFromHigh).toBeNull();
    expect(fields!.momentum).toBeNull();
    expect(fields!.drawdownFromHigh).not.toBe(0.15);
    expect(fields!.momentum).not.toBe(0.5);
  });
});

/** Quiet tape, then one session whose close sits at `position` in that bar’s range. */
function sessionBars(opts: {
  count: number;
  position: number;
  lastVolume?: number;
  priorVolume?: number;
  sessionDay: string;
  lastDay?: string;
  missingHigh?: boolean;
  rising?: boolean;
}): import("../src/tape.js").DailyBar[] {
  const priorVolume = opts.priorVolume ?? 1_000;
  const lastVolume = opts.lastVolume ?? 2_500;
  const lastDay = opts.lastDay ?? opts.sessionDay;
  const bars: import("../src/tape.js").DailyBar[] = [];
  for (let i = 0; i < opts.count; i++) {
    const isLast = i === opts.count - 1;
    const day = isLast
      ? lastDay
      : new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    if (!isLast) {
      const px = opts.rising ? 50 + i : i % 2 === 0 ? 100 : 101;
      bars.push([day, px, px + 1, px - 1, px, priorVolume]);
      continue;
    }
    const low = opts.rising ? 80 + i : 90;
    const high = opts.rising ? 82 + i : 100;
    const close = low + opts.position * (high - low);
    const barHigh = opts.missingHigh ? Number.NaN : high;
    bars.push([day, close, barHigh, low, close, lastVolume]);
  }
  return bars;
}

function rangeBars(opts: {
  prior: number;
  recent: number;
  priorFrac: number;
  recentFrac: number;
  sessionDay: string;
  lastDay?: string;
  missingHighAt?: number;
}): import("../src/tape.js").DailyBar[] {
  const total = opts.prior + opts.recent;
  const lastDay = opts.lastDay ?? opts.sessionDay;
  const bars: import("../src/tape.js").DailyBar[] = [];
  for (let i = 0; i < total; i++) {
    const isLast = i === total - 1;
    const day = isLast
      ? lastDay
      : new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const frac = i < opts.prior ? opts.priorFrac : opts.recentFrac;
    const close = i % 2 === 0 ? 100 : 101;
    const half = (frac * close) / 2;
    const high = opts.missingHighAt === i ? Number.NaN : close + half;
    bars.push([day, close, high, close - half, close, 1_000]);
  }
  return bars;
}

describe("session tape facts", () => {
  const sessionDay = "2026-09-18";

  it("publishes a close in the top of the range on at least twice the recent volume while RSI is under 65", () => {
    const fields = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.8, sessionDay }),
      sessionDay,
    );
    expect(fields?.rsi).not.toBeNull();
    expect(fields!.rsi!).toBeLessThan(65);
    expect(fields?.rangePosition).toBeGreaterThanOrEqual(0.75);
    expect(fields?.volumeVsMedian).toBeGreaterThanOrEqual(2);
    expect(fields).not.toHaveProperty("tightRange");
  });

  it("publishes a 10-session range at most 60% of the prior 60-session median", () => {
    const fields = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0.04,
        recentFrac: 0.02,
        sessionDay,
      }),
      sessionDay,
    );
    expect(fields?.tightRange).toBeCloseTo(0.5, 5);
    expect(fields?.tightRange).toBeLessThanOrEqual(0.6);
    expect(fields).not.toHaveProperty("rangePosition");
    expect(fields).not.toHaveProperty("volumeVsMedian");
  });

  it("keeps the boundary: top-quarter close and a ratio of 0.6 still pass", () => {
    const participation = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.75, sessionDay }),
      sessionDay,
    );
    expect(participation?.rangePosition).toBeCloseTo(0.75, 5);
    const tight = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0.05,
        recentFrac: 0.03,
        sessionDay,
      }),
      sessionDay,
    );
    expect(tight?.tightRange).toBeCloseTo(0.6, 5);
  });

  it("publishes nothing for a filled high, a zero-volume median, a short history, or a stale last day", () => {
    const filled = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.9, sessionDay, missingHigh: true }),
      sessionDay,
    );
    expect(filled).not.toHaveProperty("rangePosition");
    expect(filled).not.toHaveProperty("volumeVsMedian");

    const zeroVol = scoutFieldsFromBars(
      sessionBars({
        count: 30,
        position: 0.9,
        sessionDay,
        priorVolume: 0,
        lastVolume: 5_000,
      }),
      sessionDay,
    );
    expect(zeroVol).not.toHaveProperty("rangePosition");

    const short = scoutFieldsFromBars(
      sessionBars({ count: 20, position: 0.9, sessionDay }),
      sessionDay,
    );
    expect(short).not.toHaveProperty("rangePosition");
    expect(short?.rsi).not.toBeNull();

    const shortRange = scoutFieldsFromBars(
      rangeBars({
        prior: 59,
        recent: 10,
        priorFrac: 0.04,
        recentFrac: 0.02,
        sessionDay,
      }),
      sessionDay,
    );
    expect(shortRange).not.toHaveProperty("tightRange");

    const stale = scoutFieldsFromBars(
      sessionBars({
        count: 30,
        position: 0.9,
        sessionDay,
        lastDay: "2026-09-17",
      }),
      sessionDay,
    );
    expect(stale).not.toHaveProperty("rangePosition");
    expect(stale).not.toHaveProperty("tightRange");
    expect(stale?.lastClose).toBeGreaterThan(0);

    const staleRange = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0.04,
        recentFrac: 0.02,
        sessionDay,
        lastDay: "2026-09-17",
      }),
      sessionDay,
    );
    expect(staleRange).not.toHaveProperty("tightRange");
  });

  it("omits both facts when the session day is missing, RSI is stretched, the range is not tight, or a high in the window was filled", () => {
    const quiet = sessionBars({ count: 30, position: 0.9, sessionDay });
    expect(scoutFieldsFromBars(quiet)).not.toHaveProperty("rangePosition");
    expect(scoutFieldsFromBars(quiet, "")).not.toHaveProperty("rangePosition");

    const stretched = scoutFieldsFromBars(
      sessionBars({ count: 40, position: 1, sessionDay, rising: true }),
      sessionDay,
    );
    expect(stretched?.rsi).toBeGreaterThanOrEqual(65);
    expect(stretched).not.toHaveProperty("rangePosition");

    const mid = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.5, sessionDay }),
      sessionDay,
    );
    expect(mid).not.toHaveProperty("rangePosition");

    const loose = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0.04,
        recentFrac: 0.03,
        sessionDay,
      }),
      sessionDay,
    );
    expect(loose?.tightRange).toBeUndefined();

    const filledWindow = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0.04,
        recentFrac: 0.02,
        sessionDay,
        missingHighAt: 12,
      }),
      sessionDay,
    );
    expect(filledWindow).not.toHaveProperty("tightRange");

    const flatMedian = scoutFieldsFromBars(
      rangeBars({
        prior: 60,
        recent: 10,
        priorFrac: 0,
        recentFrac: 0.02,
        sessionDay,
      }),
      sessionDay,
    );
    expect(flatMedian).not.toHaveProperty("tightRange");
  });

  it("can publish both facts on one name without changing Fit", () => {
    const bars = rangeBars({
      prior: 60,
      recent: 10,
      priorFrac: 0.04,
      recentFrac: 0.02,
      sessionDay,
    });
    const last = bars[bars.length - 1]!;
    bars[bars.length - 1] = [
      last[0],
      99.8,
      100,
      99,
      99.8,
      2_500,
    ];
    const fields = scoutFieldsFromBars(bars, sessionDay);
    expect(fields?.rangePosition).toBeGreaterThanOrEqual(0.75);
    expect(fields?.volumeVsMedian).toBeGreaterThanOrEqual(2);
    expect(fields?.tightRange).toBeLessThanOrEqual(0.6);

    const base = snap({ symbol: "BOTH", quality: 0.8, growth: 0.7, rsi: 48 });
    const withFacts = snap({
      symbol: "BOTH",
      quality: 0.8,
      growth: 0.7,
      rsi: 48,
      rangePosition: fields?.rangePosition,
      volumeVsMedian: fields?.volumeVsMedian,
      tightRange: fields?.tightRange,
    });
    expect(scoreScoutCandidate(base, ["quality-growth"])?.fitScore).toBe(
      scoreScoutCandidate(withFacts, ["quality-growth"])?.fitScore,
    );
    expect(fields?.signalScore).toBeGreaterThanOrEqual(1);
  });

  it("scores a weak pass as 1 and lets stronger or extra signals raise it", () => {
    expect(participationContribution(2, 0.75)).toBe(1);
    expect(participationContribution(5, 1)).toBe(5);
    expect(tightRangeContribution(0.6)).toBeCloseTo(1);
    expect(tightRangeContribution(0)).toBeCloseTo(5);
    const severalWeak =
      participationContribution(2, 0.75) +
      tightRangeContribution(0.6) +
      tightRangeContribution(0.6);
    expect(severalWeak).toBeGreaterThan(1);
    expect(participationContribution(5, 1)).toBeGreaterThan(severalWeak - 2);

    const passed = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.8, sessionDay }),
      sessionDay,
    );
    expect(passed?.signalScore).toBeGreaterThanOrEqual(1);
    expect(
      scoutFieldsFromBars(
        sessionBars({ count: 30, position: 0.8, sessionDay }),
      ),
    ).not.toHaveProperty("signalScore");
    const quiet = scoutFieldsFromBars(
      sessionBars({ count: 30, position: 0.5, sessionDay }),
      sessionDay,
    );
    expect(quiet).not.toHaveProperty("signalScore");
  });
});

describe("applyScoutTape", () => {
  it("keeps the overlay publish stamp off last-bar fields", () => {
    const base = snap({
      symbol: "AVGO",
      tapeUpdatedAt: "2026-09-11T05:07:32.278Z",
    });
    const out = applyScoutTape(base, {
      rsi: 28,
      drawdownFromHigh: 0.4,
      momentum: 0.3,
      lastClose: 312,
    });
    expect(out.rsi).toBe(28);
    expect(out.tapeUpdatedAt).toBe("2026-09-11T05:07:32.278Z");
    expect(out.tapeReady).toBe(true);
  });

  it("does not treat unknown short-bar fields as ready tape", () => {
    const out = applyScoutTape(
      snap({
        symbol: "IPO",
        rsi: null,
        drawdownFromHigh: 0,
        momentum: 0,
        tapeReady: false,
      }),
      {
        rsi: null,
        drawdownFromHigh: null,
        momentum: null,
        lastClose: 12.5,
      },
    );
    expect(out.tapeReady).toBe(false);
    expect(out.lastClose).toBe(12.5);
    expect(out.drawdownFromHigh).toBe(0);
    expect(out.momentum).toBe(0);
    expect(out.rsi).toBeNull();
  });
});

describe("measured fundamentals only", () => {
  const tape = {
    rsi: 32,
    drawdownFromHigh: 0.4,
    momentum: 0.3,
    tapeReady: true as const,
  };

  it("does not let a missing quality and growth outrank a measured name", () => {
    const measured = snap({
      symbol: "MEASURED",
      quality: 0.42,
      growth: 0.375,
      fundamentalsSource: "frames",
      ...tape,
    });
    const unmeasured = snap({
      symbol: "STAMP",
      quality: null,
      growth: null,
      ...tape,
    });
    const ranked = rankScoutCandidates(
      [unmeasured, measured],
      ["quality-growth", "fallen-angel"],
    );
    expect(ranked[0]?.symbol).toBe("MEASURED");
    const why = ranked.find((r) => r.symbol === "STAMP")?.reasons.join(" ") ?? "";
    expect(why).not.toMatch(/Quality 50/);
    expect(why).not.toMatch(/SEC filings/);
    expect(why).toMatch(/Prices ranked this/);
    const measuredWhy =
      ranked.find((r) => r.symbol === "MEASURED")?.reasons.join(" ") ?? "";
    expect(measuredWhy).toMatch(/turnover/i);
    expect(measuredWhy).not.toMatch(/\bgrowth\b/);
  });

  it("still counts a measured 0.5 and a turnover of 0.375", () => {
    const half = snap({
      symbol: "HALF",
      quality: 0.5,
      growth: 0.375,
      fundamentalsSource: "frames",
    });
    const lower = snap({
      symbol: "LOW",
      quality: 0.2,
      growth: 0.2,
      fundamentalsSource: "frames",
    });
    expect(scoreLens("quality-growth", half)).toBeGreaterThan(
      scoreLens("quality-growth", lower) ?? 0,
    );
    const ratioOnly = snap({
      symbol: "RATIO",
      quality: 0.66,
      growth: null,
      fundamentalsSource: "frames",
    });
    const ratioWhy = scoreScoutCandidate(ratioOnly, ["quality-growth"])?.reasons.join(" ") ?? "";
    expect(ratioWhy).toMatch(/margin or cash-flow ratio/);
    expect(ratioWhy).not.toMatch(/turnover|growth/i);
  });

  it("does not invent a mid-pack score when a lens has no measured fact", () => {
    const empty = snap({
      symbol: "EMPTY",
      quality: null,
      growth: null,
      rsi: null,
      drawdownFromHigh: 0,
      momentum: 0,
      tapeReady: false,
      tags: [],
      fillsCoverageGap: false,
    });
    expect(scoreLens("momentum", empty)).toBeNull();
    expect(scoreLens("coverage-gap", empty)).toBeNull();
    expect(scoreLens("thematic", empty)).toBeNull();
    expect(scoreLens("smart-money", empty)).toBeNull();
    expect(scoreLens("insider", empty)).toBeNull();
    expect(scoreLens("event", empty)).toBeNull();
    expect(scoreLens("quality-growth", empty)).toBeNull();
    expect(scoreLens("fallen-angel", empty)).toBeNull();
    expect(scoreLens("technical", empty)).toBeNull();
  });

  it("scores a constructive weekly read and ignores an exit", () => {
    const mild = snap({
      symbol: "MILD",
      weeklyTechnical: { kind: "turned", signalScore: 0.04 },
    });
    const strong = snap({
      symbol: "STRONG",
      weeklyTechnical: { kind: "flag", signalScore: 0.1 },
    });
    const exit = snap({
      symbol: "EXIT",
      weeklyTechnical: { kind: "distribution", signalScore: 0.09 },
    });
    expect(scoreLens("technical", mild)).toBeGreaterThan(0);
    expect(scoreLens("technical", strong)).toBeGreaterThan(
      scoreLens("technical", mild) ?? 0,
    );
    expect(scoreLens("technical", exit)).toBeNull();
    const ranked = rankScoutCandidates([mild, strong, exit], ["technical"]);
    expect(ranked.map((r) => r.symbol)).toEqual(["STRONG", "MILD"]);
    expect(ranked[0]?.reasons.join(" ")).toMatch(/flag/i);
    expect(ranked[0]?.reasons.join(" ")).not.toMatch(/\b(buy|sell now)\b/i);
  });

  it("drops a name from the shortlist when no lens had a measured fact", () => {
    const bare = snap({
      symbol: "BARE",
      quality: null,
      growth: null,
      rsi: null,
      tapeReady: false,
      fillsCoverageGap: true,
      fundValScore: 0.8,
    });
    const insider = snap({
      symbol: "BUY",
      quality: null,
      growth: null,
      insiderScore: 0.7,
      insiderBuyerCount: 2,
    });
    expect(scoreScoutCandidate(bare, ["insider"])).toBeNull();
    expect(scoreScoutCandidate(bare, ["quality-growth", "fallen-angel"])).toBeNull();
    const ranked = rankScoutCandidates([bare, insider], ["insider"], {
      shortlistCap: 8,
    });
    expect(ranked.map((r) => r.symbol)).toEqual(["BUY"]);
    expect(ranked[0]?.fitScore).toBeGreaterThan(0);
  });

  it("does not let a missing mark raise thematic, coverage, smart money, or events", () => {
    const bare = snap({
      symbol: "BARE",
      quality: null,
      growth: null,
      tags: ["software"],
      fillsCoverageGap: true,
      trustedTrustWeight: 0.04,
      trustedTrustParents: ["SMT.L"],
      eventDaysUntil: 5,
      eventKind: "earnings",
      eventLabel: "Earnings",
    });
    const measured = snap({
      symbol: "MEASURED",
      quality: 0.4,
      growth: 0.48,
      tags: ["software"],
      fillsCoverageGap: true,
      trustedTrustWeight: 0.04,
      trustedTrustParents: ["SMT.L"],
      eventDaysUntil: 5,
      eventKind: "earnings",
      eventLabel: "Earnings",
    });
    for (const lens of ["thematic", "coverage-gap", "smart-money", "event"] as const) {
      expect(scoreLens(lens, bare) ?? 0).toBeLessThan(scoreLens(lens, measured) ?? 0);
    }
  });
});

describe("scout reasons and missing tape", () => {
  it("cites quality and growth marks instead of a generic snapshot line", () => {
    const scored = scoreScoutCandidate(
      snap({ symbol: "GOOD", quality: 0.9, growth: 0.8 }),
      ["quality-growth"],
    );
    expect(scored?.reasons.join(" ")).toMatch(/Quality 90/);
    expect(scored?.reasons.join(" ")).toMatch(/growth 80/);
    expect(scored?.reasons.join(" ")).toMatch(/study seed/i);
    expect(scored?.reasons.join(" ")).not.toMatch(/looks solid/i);
  });

  it("labels SEC filings so a high Fit is not read as a study-seed guess", () => {
    const scored = scoreScoutCandidate(
      snap({
        symbol: "AAPL",
        quality: 0.9,
        growth: 0.8,
        fundamentalsSource: "frames",
      }),
      ["quality-growth"],
    );
    expect(scored?.reasons.join(" ")).toMatch(/SEC filings/i);
    expect(scored?.reasons.join(" ")).toMatch(/turnover/i);
    expect(scored?.reasons.join(" ")).not.toMatch(/\bgrowth\b/);
    expect(scored?.reasons.join(" ")).not.toMatch(/study seed/i);
  });

  it("cites 6-month strength and RSI for the momentum lens", () => {
    const scored = scoreScoutCandidate(
      snap({
        symbol: "RUN",
        momentum: 0.72,
        rsi: 58,
        tapeReady: true,
      }),
      ["momentum"],
    );
    expect(scored?.reasons.join(" ")).toMatch(/6-month strength 72/);
    expect(scored?.reasons.join(" ")).toMatch(/RSI 58/);
    expect(scored?.reasons.join(" ")).not.toMatch(/firm after the recent base/i);
  });

  it("does not treat invented mid-pack tape as a fallen-angel setup", () => {
    const fake = snap({
      symbol: "ZZZ",
      quality: 0.9,
      rsi: 50,
      drawdownFromHigh: 0.15,
      momentum: 0.5,
      tapeReady: false,
    });
    const washed = snap({
      symbol: "WASH",
      quality: 0.9,
      rsi: 28,
      drawdownFromHigh: 0.4,
      momentum: 0.3,
      tapeReady: true,
    });
    expect(scoreLens("fallen-angel", fake)).toBeLessThan(
      scoreLens("fallen-angel", washed),
    );
    expect(scoreLens("fallen-angel", fake)).toBeLessThan(0.35);
    const fakeWhy = scoreScoutCandidate(fake, ["fallen-angel"])?.reasons.join(" ") ?? "";
    expect(fakeWhy).not.toMatch(/15% below/);
    expect(fakeWhy).not.toMatch(/momentum 50/i);
    const realWhy = scoreScoutCandidate(washed, ["fallen-angel"])?.reasons.join(" ") ?? "";
    expect(realWhy).toMatch(/40% below/);
    expect(realWhy).toMatch(/RSI 28/);
  });
});

describe("filterPeersOfBook", () => {
  it("returns non-held names that share a theme tag", () => {
    const universe = [
      snap({ symbol: "NVDA", tags: ["semis", "ai", "us"] }),
      snap({ symbol: "AVGO", tags: ["semis", "us"] }),
      snap({ symbol: "SHOP", tags: ["software", "us"] }),
      snap({ symbol: "ITX.MC", tags: ["consumer", "europe"] }),
    ];
    const peers = filterPeersOfBook(universe, ["NVDA"]);
    expect(peers.map((p) => p.symbol)).toEqual(["AVGO"]);
    expect(bookPeerTags(universe, ["NVDA"])).toEqual(["ai", "semis"]);
  });

  it("returns empty when the book has only region tags", () => {
    const universe = [
      snap({ symbol: "AAA", tags: ["us"] }),
      snap({ symbol: "BBB", tags: ["us", "europe"] }),
    ];
    expect(filterPeersOfBook(universe, ["AAA"])).toHaveLength(0);
  });
});

describe("smart-money overlay", () => {
  const funds: LookthroughFund[] = [
    {
      parentTicker: "SMT.L",
      parentNames: ["Scottish Mortgage"],
      asOf: "2026-06-30",
      sourceNote: "test",
      lines: [
        { underlying: "MELI", name: "MercadoLibre", weight: 0.045 },
        { underlying: "SPACE-X", name: "SpaceX", weight: 0.08 },
        { underlying: "ASML", name: "ASML", weight: 0.05 },
      ],
    },
  ];

  it("stamps trust weights and skips private placeholders", () => {
    const universe = [
      snap({ symbol: "MELI", quality: 0.7 }),
      snap({ symbol: "ASML", quality: 0.9 }),
      snap({ symbol: "SHOP", quality: 0.5 }),
    ];
    const stamped = applyTrustedTrustOverlay(universe, funds);
    expect(stamped.find((s) => s.symbol === "MELI")!.trustedTrustWeight).toBe(
      0.045,
    );
    expect(stamped.find((s) => s.symbol === "ASML")!.trustedTrustParents).toEqual([
      "SMT.L",
    ]);
    expect(stamped.find((s) => s.symbol === "SHOP")!.trustedTrustWeight).toBeUndefined();
    expect(filterTrustedTrustHoldings(stamped).map((s) => s.symbol).sort()).toEqual([
      "ASML",
      "MELI",
    ]);
  });

  it("ranks smart-money lens above names absent from trusts", () => {
    const stamped = applyTrustedTrustOverlay(
      [
        snap({ symbol: "MELI", quality: 0.7, growth: 0.6 }),
        snap({ symbol: "SHOP", quality: 0.9, growth: 0.9 }),
      ],
      funds,
    );
    expect(scoreLens("smart-money", stamped[0]!)).toBeGreaterThan(0);
    expect(scoreLens("smart-money", stamped[1]!)).toBeNull();
    const ranked = rankScoutCandidates(stamped, ["smart-money"], {
      shortlistCap: 2,
    });
    expect(ranked.map((r) => r.symbol)).toEqual(["MELI"]);
    expect(ranked[0]!.reasons.some((r) => /Smart money/i.test(r))).toBe(true);
  });

  it("stamps 13F managers and boosts multi-manager overlap", () => {
    const stamped = applySmartMoney13fOverlay(
      [
        snap({ symbol: "NVDA", quality: 0.8 }),
        snap({ symbol: "SHOP", quality: 0.9 }),
      ],
      [
        {
          symbol: "NVDA",
          weight: 0.06,
          managerLabels: ["Berkshire", "ARK", "Baillie Gifford"],
        },
      ],
    );
    expect(stamped[0]!.smartMoneyWeight).toBe(0.06);
    expect(stamped[0]!.smartMoneyManagers).toEqual([
      "Berkshire",
      "ARK",
      "Baillie Gifford",
    ]);
    expect(filterSmartMoney13fHoldings(stamped).map((s) => s.symbol)).toEqual([
      "NVDA",
    ]);
    expect(scoreLens("smart-money", stamped[0]!)).toBeGreaterThan(0);
    expect(scoreLens("smart-money", stamped[1]!)).toBeNull();
    const ranked = rankScoutCandidates(stamped, ["smart-money"], {
      shortlistCap: 2,
    });
    expect(ranked.map((r) => r.symbol)).toEqual(["NVDA"]);
    expect(ranked[0]!.reasons.some((r) => /13F/i.test(r))).toBe(true);
  });

  it("stamps Form 4 insider clusters", () => {
    const stamped = applyInsiderOverlay(
      [
        snap({ symbol: "MELI", quality: 0.8 }),
        snap({ symbol: "SHOP", quality: 0.9 }),
      ],
      [
        {
          symbol: "MELI",
          score: 0.9,
          buyerCount: 3,
          cluster: true,
        },
      ],
    );
    expect(stamped[0]!.insiderCluster).toBe(true);
    expect(scoreLens("insider", stamped[0]!)).toBeGreaterThan(0);
    expect(scoreLens("insider", stamped[1]!)).toBeNull();
    const ranked = rankScoutCandidates(stamped, ["insider"], {
      shortlistCap: 2,
    });
    expect(ranked.map((r) => r.symbol)).toEqual(["MELI"]);
    expect(ranked[0]!.reasons.some((r) => /Insider cluster/i.test(r))).toBe(
      true,
    );
  });
});


describe("applyEventOverlay", () => {
  it("stamps the nearest upcoming event onto matching symbols", () => {
    const universe = [
      snap({ symbol: "ASML", quality: 0.8 }),
      snap({ symbol: "TSLA", quality: 0.7 }),
    ];
    const out = applyEventOverlay(universe, [
      {
        symbol: "ASML",
        kind: "index-inclusion",
        date: "2026-09-18",
        title: "Index weight review",
        daysUntil: 5,
      },
      {
        symbol: "ASML",
        kind: "guidance",
        date: "2026-09-25",
        daysUntil: 12,
      },
    ]);
    const asml = out.find((s) => s.symbol === "ASML")!;
    expect(asml.eventDaysUntil).toBe(5);
    expect(asml.eventKind).toBe("index-inclusion");
    expect(asml.eventLabel?.toLowerCase()).toContain("index");
    expect(out.find((s) => s.symbol === "TSLA")?.eventDaysUntil).toBeUndefined();
  });

  it("tilts fit up when fundValScore is strong", () => {
    const base = snap({
      symbol: "ASML",
      growth: 0.7,
      quality: 0.8,
      buyable: true,
    });
    const plain = rankScoutCandidates([base], ["quality-growth"]);
    const rich = rankScoutCandidates(
      [{ ...base, fundValScore: 0.85 }],
      ["quality-growth"],
    );
    expect(rich[0]!.fitScore).toBeGreaterThan(plain[0]!.fitScore);
  });
});
