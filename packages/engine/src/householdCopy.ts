/**
 * Household-language chips, facts, and next steps for alerts and Review.
 * One source so Review, Home, Scout, and Holding say the same thing.
 */

import type { AlertRuleKind } from "./marketAlerts.js";
import type { ReviewKind } from "./review.js";
import type { SessionAlertKind } from "./sessionAlerts.js";
import type { WatchCondition } from "./scout.js";

export type HouseholdNotice = {
  /** ≤ 3 words, no jargon. */
  chip: string;
  /** What happened. */
  what: string;
  /** Why we are telling you. */
  why: string;
  /** What to do next. */
  next: string;
};

const TAPE_KINDS: ReadonlySet<string> = new Set([
  "rsi-below",
  "rsi-above",
  "drawdown-at-least",
  "ma-golden-cross",
  "ma-death-cross",
]);

const SESSION_KINDS: ReadonlySet<string> = new Set([
  "earnings",
  "ready-to-look",
  "clearance-expiring",
]);

export function tapeAlertChip(kind: AlertRuleKind): string {
  switch (kind) {
    case "rsi-below":
      return "Weak momentum";
    case "rsi-above":
      return "Strong momentum";
    case "drawdown-at-least":
      return "Below year high";
    case "ma-golden-cross":
      return "Trend turned up";
    case "ma-death-cross":
      return "Trend turned down";
  }
}

export function sessionAlertChip(kind: SessionAlertKind): string {
  if (kind === "earnings") return "Report due";
  if (kind === "ready-to-look") return "Checks passed";
  return "Window closing";
}

export function reviewKindChip(kind: ReviewKind): string {
  switch (kind) {
    case "ready-to-look":
      return "Checks passed";
    case "clearance-expiring":
      return "Window closing";
    case "clearance-open":
      return "Cleared to trade";
    case "clearance-requested":
      return "Waiting on work";
    case "deploy":
      return "Cash to invest";
    case "earnings":
      return "Report due";
    case "index-inclusion":
      return "Index change";
    case "spin-off":
      return "Spin-off due";
    case "ipo":
      return "IPO window";
    case "guidance":
      return "Company update";
    case "ex-dividend":
      return "Dividend date";
    case "rule-hit":
      return "Swing check";
    case "reentry-ready":
      return "Buy-back window";
    case "journal-review":
      return "Grade this trade";
  }
}

function noticeChip(kind: string): string {
  if (TAPE_KINDS.has(kind)) return tapeAlertChip(kind as AlertRuleKind);
  if (SESSION_KINDS.has(kind)) return sessionAlertChip(kind as SessionAlertKind);
  if (isReviewKind(kind)) return reviewKindChip(kind);
  return kind.replace(/-/g, " ");
}

export function reviewKindNext(kind: ReviewKind): string {
  switch (kind) {
    case "ready-to-look":
      return "Open the chart and decide: study further, log a decision, or pass.";
    case "reentry-ready":
      return "Open the chart and decide whether the buy-back level still makes sense.";
    case "clearance-expiring":
      return "Place the trade at Hargreaves Lansdown before the window ends, or dismiss if you are not trading.";
    case "clearance-open":
      return "Place the trade at Hargreaves Lansdown, then log the decision.";
    case "clearance-requested":
      return "Wait for work to approve it, or leave it if the trade is off.";
    case "deploy":
      return "Save an idea to the watchlist, then log a decision before you send cash.";
    case "earnings":
      return "Read the chart and size before results come out.";
    case "journal-review":
      return "Open Decisions and grade what actually happened versus the note you wrote.";
    case "rule-hit":
      return "Open the Holding Decide strip — the core stay put unless you choose a swing slice.";
    case "index-inclusion":
    case "spin-off":
    case "ipo":
    case "guidance":
    case "ex-dividend":
      return "Open the chart for context. This is background, not an order.";
  }
}

export function reviewPrimaryAction(kind: ReviewKind): string {
  if (kind === "deploy") return "See this month";
  if (kind === "journal-review") return "Open decisions";
  if (
    kind === "clearance-expiring" ||
    kind === "clearance-open" ||
    kind === "clearance-requested"
  ) {
    return "Open chart";
  }
  return "Open chart";
}

export function clearanceIntentPhrase(intent?: string): string {
  if (!intent) return "trade";
  if (intent === "swing-sell") return "swing sell";
  if (intent === "swing-buy") return "swing buy-back";
  return intent.replace(/-/g, " ");
}

export function ruleIntentLabel(intent: string): string {
  if (intent === "swing-sell") return "Swing sell";
  if (intent === "swing-buy") return "Swing buy-back";
  if (intent === "review") return "Review the slice";
  if (intent === "trim") return "Trim";
  if (intent === "add") return "Add";
  if (intent === "hold") return "Hold";
  return intent.replace(/-/g, " ");
}

export function tapeAlertNotice(
  kind: AlertRuleKind,
  symbol: string,
  facts?: { pctBelowHigh?: number; rsi?: number; threshold?: number },
): HouseholdNotice {
  const sym = symbol.toUpperCase();
  const rsiBit =
    facts?.rsi != null ? `Momentum score ${Math.round(facts.rsi)}` : "Momentum";
  const th = facts?.threshold != null ? String(Math.round(facts.threshold)) : null;

  switch (kind) {
    case "drawdown-at-least": {
      const pct =
        facts?.pctBelowHigh != null
          ? `${Math.round(facts.pctBelowHigh)}%`
          : "a long way";
      return {
        chip: tapeAlertChip(kind),
        what: `${sym} is ${pct} below its highest price in the last year.`,
        why: "You asked to be told when a pullback this deep happens. It is a study moment, not a buy signal.",
        next: "Open the chart and decide: study further, log a decision, or pass.",
      };
    }
    case "rsi-below":
      return {
        chip: tapeAlertChip(kind),
        what: `${sym} recent price momentum is weak${facts?.rsi != null ? ` (${rsiBit}${th ? `, at or below ${th}` : ""})` : ""}.`,
        why: "Weak prices can be a study moment — or a name that stays weak.",
        next: "Open the chart, then log a decision or pass.",
      };
    case "rsi-above":
      return {
        chip: tapeAlertChip(kind),
        what: `${sym} recent price momentum is strong${facts?.rsi != null ? ` (${rsiBit}${th ? `, at or above ${th}` : ""})` : ""}.`,
        why: "A strong run can mean the swing slice is in the sell zone — the core stay put unless you choose.",
        next: "Open Holding Decide and decide whether to swing the opted-in slice or hold.",
      };
    case "ma-golden-cross":
      return {
        chip: tapeAlertChip(kind),
        what: `${sym} medium-term average has crossed above the long-term average.`,
        why: "The trend just turned up on the daily prices you watch.",
        next: "Open the chart and decide whether this changes a study or a hold — not an automatic buy.",
      };
    case "ma-death-cross":
      return {
        chip: tapeAlertChip(kind),
        what: `${sym} medium-term average has crossed below the long-term average.`,
        why: "The trend just turned down on the daily prices you watch.",
        next: "Open the chart and decide whether this changes a hold or a trim — not an automatic sell.",
      };
  }
}

export function sessionAlertNotice(
  kind: SessionAlertKind,
  symbol: string,
  facts?: { when?: string; date?: string; hoursRemaining?: number; intent?: string },
): HouseholdNotice {
  const sym = symbol.toUpperCase();
  if (kind === "earnings") {
    const when = facts?.when ?? "soon";
    const dateBit = facts?.date ? ` (${facts.date})` : "";
    return {
      chip: sessionAlertChip(kind),
      what: `${sym} reports results ${when}${dateBit}.`,
      why: "Results can move the price. Size is harder to redo after they come out.",
      next: "Open the chart and decide whether to act before the report, or wait.",
    };
  }
  if (kind === "ready-to-look") {
    return {
      chip: sessionAlertChip(kind),
      what: `Every watch check you set for ${sym} is now true.`,
      why: "Ideas was waiting for these checks. Passing them means it is time to study — not time to buy.",
      next: "Open the chart and decide: log a study note, or pass.",
    };
  }
  const hrs = facts?.hoursRemaining;
  const window =
    hrs != null && hrs > 0
      ? `in about ${Math.max(1, Math.round(hrs))} hours`
      : "soon";
  const intent = clearanceIntentPhrase(facts?.intent);
  return {
    chip: sessionAlertChip(kind),
    what: `Work clearance to ${intent} ${sym} ends ${window}.`,
    why: "After the window, you need a new grant before you can place that trade.",
    next: "Place the trade at Hargreaves Lansdown before it lapses, or dismiss if you are not trading.",
  };
}

export function noticeFromStoredAlert(
  kind: string,
  symbol: string,
  message: string,
): HouseholdNotice {
  const sym = symbol.toUpperCase();
  const pct = Number(message.match(/(\d+(?:\.\d+)?)\s*%/)?.[1]);
  const rsi = Number(message.match(/(?:RSI|Momentum score)\s+(\d+)/i)?.[1]);
  const threshold = Number(
    message.match(/[≤≥]\s*(\d+)/)?.[1] ??
      message.match(/(?:below|above)\s+(\d+)/i)?.[1],
  );
  const hours = Number(
    message.match(/~(\d+)\s*h/i)?.[1] ??
      message.match(/about\s+(\d+)\s+hours?/i)?.[1],
  );
  const date = message.match(/\((\d{4}-\d{2}-\d{2})\)/)?.[1];
  const when = /today/i.test(message)
    ? "today"
    : /tomorrow/i.test(message)
      ? "tomorrow"
      : /\bin \d+ days\b/i.test(message)
        ? message.match(/in \d+ days/i)?.[0]
        : undefined;
  const intentMatch = message.match(/\bto\s+(sell|buy|swing sell|swing buy-back|swing-sell|swing-buy)\b/i);

  if (TAPE_KINDS.has(kind)) {
    return tapeAlertNotice(kind as AlertRuleKind, sym, {
      pctBelowHigh: Number.isFinite(pct) ? pct : undefined,
      rsi: Number.isFinite(rsi) ? rsi : undefined,
      threshold: Number.isFinite(threshold) ? threshold : undefined,
    });
  }
  if (SESSION_KINDS.has(kind)) {
    return sessionAlertNotice(kind as SessionAlertKind, sym, {
      when,
      date,
      hoursRemaining: Number.isFinite(hours) ? hours : undefined,
      intent: intentMatch?.[1],
    });
  }
  return {
    chip: noticeChip(kind),
    what: message.trim() || `${sym} needs a look.`,
    why: "Saved so it does not get lost.",
    next: "Open the chart and decide what, if anything, to do.",
  };
}

export function reviewItemTitle(
  kind: ReviewKind,
  symbol: string | undefined,
  extra?: { when?: string; intent?: string; monthlyGbp?: number },
): string {
  const sym = symbol?.toUpperCase() ?? "";
  switch (kind) {
    case "ready-to-look":
      return `${sym} — your watch checks passed`;
    case "reentry-ready":
      return `${sym} — buy-back window is open`;
    case "journal-review":
      return `${sym} — grade this trade`;
    case "earnings":
      return `${sym} — results ${extra?.when ?? "soon"}`;
    case "clearance-expiring":
      return `${sym} — work clearance is about to end`;
    case "clearance-open":
      return `${sym} — cleared to trade`;
    case "clearance-requested":
      return `${sym} — waiting on work clearance`;
    case "rule-hit":
      return `${sym} — ${ruleIntentLabel(extra?.intent ?? "review").toLowerCase()}`;
    case "deploy": {
      const gbp = extra?.monthlyGbp != null
        ? `£${Math.round(extra.monthlyGbp).toLocaleString("en-GB")}`
        : "cash";
      return `Put ${gbp} to work this month`;
    }
    case "index-inclusion":
      return `${sym} — index change ${extra?.when ?? ""}`.trim();
    case "spin-off":
      return `${sym} — spin-off ${extra?.when ?? ""}`.trim();
    case "ipo":
      return `${sym} — IPO window ${extra?.when ?? ""}`.trim();
    case "guidance":
      return `${sym} — company update ${extra?.when ?? ""}`.trim();
    case "ex-dividend":
      return `${sym} — dividend date ${extra?.when ?? ""}`.trim();
  }
}

export function watchConditionPlain(c: WatchCondition): string {
  if (c.kind === "rsi-below") return `RSI at or below ${c.value}`;
  if (c.kind === "rsi-above") return `RSI at or above ${c.value}`;
  if (c.kind === "price-below") return `Price at or below ${c.value}`;
  if (c.kind === "price-above") return `Price at or above ${c.value}`;
  if (c.kind === "wait-for-earnings") {
    return c.value === 1
      ? "Results due within 1 day"
      : `Results due within ${c.value} days`;
  }
  if (c.kind === "fund-val-at-least") {
    return `Valuation vs its history at least ${Math.round(c.value * 100)}`;
  }
  return `At least ${Math.round(c.value * 100)}% below the year high`;
}

function isReviewKind(kind: string): kind is ReviewKind {
  return (
    kind === "ready-to-look" ||
    kind === "clearance-expiring" ||
    kind === "clearance-open" ||
    kind === "clearance-requested" ||
    kind === "deploy" ||
    kind === "earnings" ||
    kind === "index-inclusion" ||
    kind === "spin-off" ||
    kind === "ipo" ||
    kind === "guidance" ||
    kind === "ex-dividend" ||
    kind === "rule-hit" ||
    kind === "reentry-ready" ||
    kind === "journal-review"
  );
}
