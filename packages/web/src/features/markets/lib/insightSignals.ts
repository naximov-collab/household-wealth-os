/**
 * Book-derived Markets insights. Glanceable signal + short why.
 * Uses existing performance / PAD / events — no new Worker history.
 */

import type { ContributionRow, PortfolioEvent } from "@investment-tracker/engine";
import {
  groupContributionsByTicker,
  tickerGroupKey,
} from "@/features/markets/lib/groupByTicker";
import { portfolioPadSummary } from "@/features/markets/lib/padUi";
import {
  isOpenHolding,
  type OwnerTag,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";

export type InsightTone = "positive" | "negative" | "warn" | "accent" | "neutral";

export type InsightCopy = {
  signal: string;
  tone: InsightTone;
  why: string;
};

/** Live policy monthly deploy (£); falls back to £5,000. */
export function monthlyDeployGbp(): number {
  const n = loadMarketPolicy().monthlyDeployGbp;
  return Number.isFinite(n) && n > 0 ? n : 5_000;
}
const SOFT_CONC_PCT = 25;

const MS_DAY = 86_400_000;

export function monthsBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso.slice(0, 10) + "T00:00:00Z");
  const b = Date.parse(toIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return (b - a) / (365.25 * MS_DAY / 12);
}

export function gbpPerShareFromEvent(e: PortfolioEvent): number | null {
  if (e.qty > 1e-9 && Number.isFinite(e.cash) && e.cash !== 0) {
    return Math.abs(e.cash) / e.qty;
  }
  if (e.unitCostP != null && Number.isFinite(e.unitCostP) && e.unitCostP > 0) {
    return e.unitCostP / 100;
  }
  return null;
}

export function readBenchmark(args: {
  presetLabel: string;
  twrAlphaAnnual: number | null;
  portfolioTwr: number | null;
  portfolioXirr: number | null;
  source?: string;
}): InsightCopy {
  const alpha = args.twrAlphaAnnual;
  const twr = args.portfolioTwr;
  const xirr = args.portfolioXirr;
  const pct = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;
  const skill =
    twr != null
      ? `Picks (TWR) ${pct(twr)} a year`
      : "Picks (TWR) need a longer path";
  const house =
    xirr != null
      ? `household money-weighted (XIRR) ${pct(xirr)}`
      : "XIRR needs more cash-flow history";
  const src =
    args.source === "yahoo_fallback"
      ? " The tracker’s price history did not load, so this uses a steady path."
      : "";

  if (alpha == null) {
    return {
      signal: "Need a return path to compare",
      tone: "neutral",
      why: `${skill}; ${house}. Pick a benchmark on Performance when history is in.${src}`,
    };
  }
  if (alpha > 0.01) {
    return {
      signal: `Ahead of ${args.presetLabel}`,
      tone: "positive",
      why: `${skill} vs that simple alternative — about ${pct(alpha)} a year ahead. ${house.charAt(0).toUpperCase()}${house.slice(1)}. You decide if the gap is worth the extra names.${src}`,
    };
  }
  if (alpha < -0.01) {
    return {
      signal: `Behind ${args.presetLabel}`,
      tone: "warn",
      why: `${skill} trails that path by about ${pct(Math.abs(alpha))} a year. ${house.charAt(0).toUpperCase()}${house.slice(1)}. A gap is a review, not an order.${src}`,
    };
  }
  return {
    signal: `In line with ${args.presetLabel}`,
    tone: "accent",
    why: `${skill} sits close to that path (within about a point). ${house.charAt(0).toUpperCase()}${house.slice(1)}.${src}`,
  };
}

type ConcentrationInsight = InsightCopy & {
  topLabel: string;
  householdPct: number;
  bothWrappers: boolean;
};

export function readConcentration(args: {
  holdings: TaggedHolding[];
  marketValueOf: (owner: string, account: string, stock: string) => number | null;
  ownerFilter?: "ALL" | OwnerTag;
}): ConcentrationInsight {
  const rows = args.holdings.filter(isOpenHolding);
  const byKey = new Map<
    string,
    { label: string; mv: number; accounts: Set<string>; owners: Set<string> }
  >();
  for (const h of rows) {
    if (args.ownerFilter && args.ownerFilter !== "ALL" && h.owner !== args.ownerFilter) {
      continue;
    }
    const key = tickerGroupKey(h.stock);
    const mv = args.marketValueOf(h.owner, h.account, h.stock) ?? h.heldCost;
    const cur = byKey.get(key) ?? {
      label: h.stock,
      mv: 0,
      accounts: new Set<string>(),
      owners: new Set<string>(),
    };
    cur.mv += Math.max(mv, 0);
    cur.accounts.add(String(h.account));
    cur.owners.add(h.owner);
    byKey.set(key, cur);
  }
  const list = [...byKey.values()].sort((a, b) => b.mv - a.mv);
  const total = list.reduce((s, r) => s + r.mv, 0);
  const top = list[0];
  if (!top || total <= 0) {
    return {
      signal: "No open book to size",
      tone: "neutral",
      why: "Import Hargreaves Lansdown history to see whether one name dominates the combined ISA and SIPP.",
      topLabel: "",
      householdPct: 0,
      bothWrappers: false,
    };
  }
  const pct = (top.mv / total) * 100;
  const both =
    top.accounts.has("ISA") && top.accounts.has("SIPP");
  const cap = SOFT_CONC_PCT;
  let signal: string;
  let tone: InsightTone;
  if (pct >= 35) {
    signal = `One name is ${pct.toFixed(0)}% of the pension`;
    tone = "warn";
  } else if (pct >= cap) {
    signal = `Largest name is ${pct.toFixed(0)}% — eyes open`;
    tone = "warn";
  } else {
    signal = `Largest name is ${pct.toFixed(0)}% — under a quarter`;
    tone = "positive";
  }
  const wrapper = both
    ? " It sits in both ISA and SIPP, so a trim is never a blended sale."
    : "";
  const why =
    pct >= cap
      ? `${top.label} is the largest company in the combined book. A high weight can be the thesis — this is eyes open, not an order.${wrapper}`
      : `${top.label} is the largest company, still under the soft ${cap}% household cap.${wrapper}`;
  return {
    signal,
    tone,
    why,
    topLabel: top.label,
    householdPct: pct,
    bothWrappers: both,
  };
}

type HelperDragInsight = InsightCopy & {
  helperLabel: string;
  dragLabel: string;
};

export function readHelperDrag(rows: ContributionRow[]): HelperDragInsight {
  const grouped = groupContributionsByTicker(rows);
  if (grouped.length === 0) {
    return {
      signal: "No contribution yet",
      tone: "neutral",
      why: "Contribution needs prices and history. Refresh prices after a Hargreaves Lansdown import.",
      helperLabel: "",
      dragLabel: "",
    };
  }
  const byHelp = [...grouped].sort(
    (a, b) => b.totalContribution - a.totalContribution,
  );
  const helper = byHelp[0];
  const drag = byHelp[byHelp.length - 1];
  const same = helper.key === drag.key;
  if (same) {
    return {
      signal: `${helper.label} is the only line`,
      tone: "accent",
      why: "One name carries the book. Helper and drag are the same line until more names have P&L.",
      helperLabel: helper.label,
      dragLabel: drag.label,
    };
  }
  const dragReview = drag.totalContribution < 0;
  return {
    signal: dragReview
      ? `${helper.label} helps · ${drag.label} is the drag`
      : `${helper.label} helps most · ${drag.label} least`,
    tone: dragReview ? "warn" : "accent",
    why: dragReview
      ? `${helper.label} added the most (realised plus unrealised). ${drag.label} is the biggest drag — review, never a sell order. A long hold can look like a drag on purpose.`
      : `${helper.label} contributed the most; ${drag.label} the least. Neither is an order.`,
    helperLabel: helper.label,
    dragLabel: drag.label,
  };
}

export function readPad(
  holdings: TaggedHolding[],
  asOf: string,
  minDays?: number,
): InsightCopy {
  const pad = portfolioPadSummary(holdings, asOf, minDays);
  if (pad.minDays <= 0) {
    return {
      signal: "Lot clock is off",
      tone: "positive",
      why: "The 30-day purchase clock is off in Investment policy. Each lot still has a buy date on the holding.",
    };
  }
  if (pad.restrictedLotCount <= 0) {
    return {
      signal: `Nothing bought in the last ${pad.minDays} days`,
      tone: "positive",
      why: `Every purchase is older than ${pad.minDays} days.`,
    };
  }
  const first = pad.restrictedLines[0];
  const days = first?.status.daysRemaining;
  const extra =
    pad.restrictedLotCount > 1
      ? ` ${pad.restrictedLotCount} lots in total.`
      : "";
  return {
    signal: `A lot was bought in the last ${pad.minDays} days`,
    tone: "neutral",
    why: `${first?.stock ?? "A name"} — ${days != null ? `about ${days} day${days === 1 ? "" : "s"} to go` : "still inside"} on the ${pad.minDays}-day clock.${extra}`,
  };
}
