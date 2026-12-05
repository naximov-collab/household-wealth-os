/**
 * Review queue ranking — compose ready-to-look, calendar, and deploy into
 * one weight × urgency list. Pure maths; the UI supplies facts.
 */

import { clearanceIntentPhrase, reviewItemTitle } from "./householdCopy.js";

export type ReviewKind =
  | "ready-to-look"
  | "clearance-expiring"
  | "clearance-open"
  | "clearance-requested"
  | "deploy"
  | "earnings"
  | "index-inclusion"
  | "spin-off"
  | "ipo"
  | "guidance"
  | "ex-dividend"
  | "rule-hit"
  | "reentry-ready"
  | "journal-review";

export type ReviewItem = {
  id: string;
  kind: ReviewKind;
  /** Yahoo-style ticker when the item is about a name. */
  symbol?: string;
  title: string;
  why: string;
  /** 0–1 urgency (1 = act soon). */
  urgency: number;
  /** 0–1 book weight (or 1 for scout / cash deploy). */
  weight: number;
  /** urgency × weight — higher sorts first. */
  score: number;
};

export function reviewScore(urgency: number, weight: number): number {
  const u = clamp01(urgency);
  const w = clamp01(weight);
  return Math.round(u * w * 1_000) / 1_000;
}

export function rankReviewItems(items: ReviewItem[]): ReviewItem[] {
  return [...items].sort(
    (a, b) =>
      b.score - a.score ||
      b.urgency - a.urgency ||
      (a.symbol ?? "").localeCompare(b.symbol ?? "") ||
      a.id.localeCompare(b.id),
  );
}

export type ReadyToLookInput = {
  id: string;
  symbol: string;
  /** Human why line (met conditions). */
  why: string;
};

export type ClearanceQueueInput = {
  id: string;
  symbol: string;
  intent: string;
  /** requested | granted | … */
  state: string;
  /** Hours left when granted and still active; null otherwise. */
  hoursRemaining: number | null;
  /** Fraction of book in this name, 0–1. */
  weight: number;
};

export type DeployQueueInput = {
  monthlyGbp: number;
  /** Short plan line, e.g. wrapper split. */
  planLine: string;
  /** True when there is still cash / allowance to put to work. */
  hasRoom: boolean;
};

export type EarningsQueueInput = {
  id: string;
  symbol: string;
  /** ISO day of the next earnings. */
  date: string;
  /** Days until earnings (0 = today). */
  daysUntil: number;
  /** Fraction of book in this name, 0–1; scout names use a modest default. */
  weight: number;
};

export type RuleHitQueueInput = {
  id: string;
  symbol: string;
  /** Short intent label, e.g. swing-sell. */
  intent: string;
  why: string;
  /** Fraction of book in this name, 0–1. */
  weight: number;
};

export type CalendarQueueInput = {
  id: string;
  symbol: string;
  kind: "index-inclusion" | "spin-off" | "ipo" | "guidance" | "ex-dividend";
  date: string;
  daysUntil: number;
  weight: number;
  title?: string;
};

export type ReentryQueueInput = {
  id: string;
  symbol: string;
  why: string;
};

export type JournalReviewQueueInput = {
  id: string;
  symbol: string;
  /** Days past the review date; 0 = due today. */
  daysOverdue: number;
  why: string;
};

/**
 * Build a ranked Review queue from Scout-ready names, clearances, and deploy.
 */
export function buildReviewQueue(args: {
  readyToLook?: ReadyToLookInput[];
  clearances?: ClearanceQueueInput[];
  deploy?: DeployQueueInput | null;
  earnings?: EarningsQueueInput[];
  calendar?: CalendarQueueInput[];
  ruleHits?: RuleHitQueueInput[];
  reentries?: ReentryQueueInput[];
  journalReviews?: JournalReviewQueueInput[];
}): ReviewItem[] {
  const items: ReviewItem[] = [];

  for (const r of args.reentries ?? []) {
    const urgency = 0.8;
    const weight = 0.5;
    items.push({
      id: `reentry:${r.id}`,
      kind: "reentry-ready",
      symbol: r.symbol,
      title: reviewItemTitle("reentry-ready", r.symbol),
      why: r.why,
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  for (const j of args.journalReviews ?? []) {
    const days = Math.max(0, j.daysOverdue);
    const urgency = days === 0 ? 0.62 : days <= 7 ? 0.7 : 0.78;
    const weight = 0.42;
    items.push({
      id: `jnl:${j.id}`,
      kind: "journal-review",
      symbol: j.symbol,
      title: reviewItemTitle("journal-review", j.symbol),
      why: j.why,
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  for (const r of args.readyToLook ?? []) {
    const urgency = 0.85;
    const weight = 0.55;
    items.push({
      id: `ready:${r.id}`,
      kind: "ready-to-look",
      symbol: r.symbol,
      title: reviewItemTitle("ready-to-look", r.symbol),
      why: r.why,
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  for (const e of args.earnings ?? []) {
    const days = Math.max(0, e.daysUntil);
    const urgency =
      days === 0 ? 0.95 : days <= 2 ? 0.9 : days <= 7 ? 0.72 : 0.4;
    const weight = Math.max(clamp01(e.weight), 0.45);
    const when =
      days === 0
        ? "today"
        : days === 1
          ? "tomorrow"
          : `in ${days} days (${e.date})`;
    items.push({
      id: `earn:${e.id}`,
      kind: "earnings",
      symbol: e.symbol,
      title: reviewItemTitle("earnings", e.symbol, { when }),
      why: "Results are on the calendar. Size is harder to redo after they come out.",
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  for (const c of args.calendar ?? []) {
    const days = Math.max(0, c.daysUntil);
    const urgency =
      days === 0 ? 0.88 : days <= 3 ? 0.8 : days <= 10 ? 0.62 : 0.38;
    const weight = Math.max(clamp01(c.weight), 0.4);
    const when =
      days === 0
        ? "today"
        : days === 1
          ? "tomorrow"
          : `in ${days} days (${c.date})`;
    items.push({
      id: `cal:${c.id}`,
      kind: c.kind,
      symbol: c.symbol,
      title: reviewItemTitle(c.kind, c.symbol, { when }),
      why:
        c.title?.trim() ||
        "On the company calendar — useful context before size or clearance.",
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }


  for (const h of args.ruleHits ?? []) {
    const urgency =
      h.intent === "swing-sell" || h.intent === "swing-buy" ? 0.82 : 0.7;
    const weight = Math.max(clamp01(h.weight), 0.45);
    items.push({
      id: `rule:${h.id}`,
      kind: "rule-hit",
      symbol: h.symbol,
      title: reviewItemTitle("rule-hit", h.symbol, { intent: h.intent }),
      why: h.why,
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  for (const c of args.clearances ?? []) {
    const weight = clamp01(c.weight);
    if (c.state === "requested") {
      const urgency = 0.7;
      items.push({
        id: `clr:${c.id}`,
        kind: "clearance-requested",
        symbol: c.symbol,
        title: reviewItemTitle("clearance-requested", c.symbol),
        why: `Waiting on work to grant a ${clearanceIntentPhrase(c.intent)}.`,
        urgency,
        weight: Math.max(weight, 0.35),
        score: reviewScore(urgency, Math.max(weight, 0.35)),
      });
      continue;
    }
    if (c.hoursRemaining != null && c.hoursRemaining > 0) {
      const hours = c.hoursRemaining;
      const urgency =
        hours <= 6 ? 0.95 : hours <= 24 ? 0.8 : hours <= 48 ? 0.65 : 0.45;
      const kind: ReviewKind =
        hours <= 12 ? "clearance-expiring" : "clearance-open";
      items.push({
        id: `clr:${c.id}`,
        kind,
        symbol: c.symbol,
        title: reviewItemTitle(kind, c.symbol),
        why: `Work clearance to ${clearanceIntentPhrase(c.intent)} — about ${Math.max(1, Math.round(hours))} hours left.`,
        urgency,
        weight: Math.max(weight, 0.3),
        score: reviewScore(urgency, Math.max(weight, 0.3)),
      });
    }
  }

  const deploy = args.deploy;
  if (deploy && deploy.hasRoom && deploy.monthlyGbp > 0) {
    const urgency = 0.4;
    const weight = 0.9;
    items.push({
      id: "deploy:month",
      kind: "deploy",
      title: reviewItemTitle("deploy", undefined, {
        monthlyGbp: deploy.monthlyGbp,
      }),
      why: deploy.planLine,
      urgency,
      weight,
      score: reviewScore(urgency, weight),
    });
  }

  return rankReviewItems(items);
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}
