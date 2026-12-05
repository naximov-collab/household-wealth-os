/**
 * The one answer the simplified holding page gives: Hold, Review, or a tested
 * action, plus which way untested readings lean. Pure, so it can be tested.
 */

import type { Decision, HoldingStatus } from "@investment-tracker/engine";

type HoldingAnswer = {
  chip: string;
  tone: "accent" | "warn" | "neutral";
  sentence: string;
};

const VERB: Record<Decision["kind"], string> = {
  "buy-back": "Buy back",
  "swing-trim": "Swing trim",
  add: "Add",
  exit: "Exit",
  review: "Review",
  "decide-tail": "Review",
};

function gbp0(n: number): string {
  return `£${Math.round(n).toLocaleString("en-GB")}`;
}

export function holdingAnswer(status: HoldingStatus | null, action: Decision | null): HoldingAnswer {
  if (action && status?.status === "action") {
    const parts = [VERB[action.kind]];
    if (action.amountGbp != null) parts.push(gbp0(action.amountGbp));
    const where = [action.owner, action.account].filter(Boolean).join(" ");
    if (where) parts.push(where);
    return { chip: parts.join(" · "), tone: action.kind === "swing-trim" || action.kind === "exit" ? "warn" : "accent", sentence: action.why };
  }
  if (status?.status === "review") {
    return {
      chip: "Review",
      tone: "warn",
      sentence: action?.why ?? `${status.note}. A prompt from your own rules to look again, not a trade.`,
    };
  }
  const lean = status?.lean;
  const chip = lean === "up" ? "Hold · chart leans up (untested)" : lean === "weak" ? "Hold · chart leans weak (untested)" : "Hold";
  const sentence =
    status?.status === "watch"
      ? "Nothing proven says act. The chart readings under Why are not statistically proven to work, so they are a lean, not a reason to trade."
      : "Nothing tested says act, and no chart reading stands out this week.";
  return { chip, tone: "neutral", sentence };
}
