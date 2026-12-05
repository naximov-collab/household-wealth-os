import { describe, expect, it } from "vitest";
import {
  buildReviewQueue,
  rankReviewItems,
  reviewScore,
  type ReviewItem,
} from "../src/review.js";

describe("reviewScore", () => {
  it("multiplies urgency and weight", () => {
    expect(reviewScore(1, 0.5)).toBe(0.5);
    expect(reviewScore(0.5, 0.5)).toBe(0.25);
  });
});

describe("rankReviewItems", () => {
  it("sorts by score descending", () => {
    const items: ReviewItem[] = [
      {
        id: "a",
        kind: "deploy",
        title: "a",
        why: "",
        urgency: 0.4,
        weight: 0.9,
        score: 0.36,
      },
      {
        id: "b",
        kind: "ready-to-look",
        title: "b",
        why: "",
        urgency: 0.85,
        weight: 0.55,
        score: 0.468,
      },
    ];
    expect(rankReviewItems(items).map((i) => i.id)).toEqual(["b", "a"]);
  });
});

describe("buildReviewQueue", () => {
  it("ranks expiring clearance above deploy", () => {
    const queue = buildReviewQueue({
      readyToLook: [
        { id: "w1", symbol: "TSLA", why: "RSI below 30" },
      ],
      clearances: [
        {
          id: "c1",
          symbol: "NVDA",
          intent: "swing-sell",
          state: "granted",
          hoursRemaining: 4,
          weight: 0.55,
        },
      ],
      deploy: {
        monthlyGbp: 5_000,
        planLine: "ISA first, then SIPP",
        hasRoom: true,
      },
    });
    // 0.95 × 0.55 beats ready-to-look 0.85 × 0.55
    expect(queue[0]!.kind).toBe("clearance-expiring");
    expect(queue.some((i) => i.kind === "ready-to-look")).toBe(true);
    expect(queue.some((i) => i.kind === "deploy")).toBe(true);
    expect(queue.find((i) => i.kind === "deploy")!.title).toContain("5,000");
  });

  it("ranks near earnings above deploy", () => {
    const queue = buildReviewQueue({
      earnings: [
        {
          id: "TSLA",
          symbol: "TSLA",
          date: "2026-09-05",
          daysUntil: 2,
          weight: 0.4,
        },
      ],
      deploy: {
        monthlyGbp: 5_000,
        planLine: "ISA first",
        hasRoom: true,
      },
    });
    expect(queue[0]!.kind).toBe("earnings");
    expect(queue[0]!.title).toContain("in 2 days");
  });
});


describe("calendar review kinds", () => {
  it("ranks index inclusion and ex-dividend calendar items", () => {
    const queue = buildReviewQueue({
      calendar: [
        {
          id: "asml-idx",
          symbol: "ASML",
          kind: "index-inclusion",
          date: "2026-09-18",
          daysUntil: 3,
          weight: 0.5,
          title: "Index weight review",
        },
        {
          id: "tsla-xd",
          symbol: "TSLA",
          kind: "ex-dividend",
          date: "2026-09-12",
          daysUntil: 2,
          weight: 0.4,
        },
      ],
    });
    expect(queue.some((i) => i.kind === "index-inclusion")).toBe(true);
    expect(queue.some((i) => i.kind === "ex-dividend")).toBe(true);
    expect(queue[0]!.score).toBeGreaterThan(0);
  });
});

describe("rule-hit review kinds", () => {
  it("ranks conviction rule hits in the queue", () => {
    const queue = buildReviewQueue({
      ruleHits: [
        {
          id: "TSLA-rsi-sell",
          symbol: "TSLA",
          intent: "swing-sell",
          why: "Daily RSI 72 is at or above 70",
          weight: 0.5,
        },
      ],
      deploy: {
        monthlyGbp: 5_000,
        planLine: "ISA first",
        hasRoom: true,
      },
    });
    expect(queue.some((i) => i.kind === "rule-hit")).toBe(true);
    expect(queue.find((i) => i.kind === "rule-hit")!.symbol).toBe("TSLA");
  });
});

describe("re-entry and journal review kinds", () => {
  it("ranks a ready re-entry watch", () => {
    const queue = buildReviewQueue({
      reentries: [
        {
          id: "w-exit",
          symbol: "XYZ",
          why: "Re-entry after full exit · price ≤ 12",
        },
      ],
      deploy: {
        monthlyGbp: 5_000,
        planLine: "ISA first",
        hasRoom: true,
      },
    });
    expect(queue.some((i) => i.kind === "reentry-ready")).toBe(true);
    expect(queue.find((i) => i.kind === "reentry-ready")!.title).toContain(
      "buy-back window",
    );
  });

  it("surfaces an overdue journal review", () => {
    const queue = buildReviewQueue({
      journalReviews: [
        {
          id: "j1",
          symbol: "TSLA",
          daysOverdue: 3,
          why: "Pending swing-sell — review the outcome",
        },
      ],
    });
    expect(queue[0]!.kind).toBe("journal-review");
    expect(queue[0]!.symbol).toBe("TSLA");
  });
});
