/**
 * Typed market rules → RuleHit[]. Pure evaluation against tape stats + policy.
 */

import type { TapeStats } from "./tape.js";

export type RuleKind =
  | "rsi-overbought"
  | "rsi-oversold"
  | "below-ma50"
  | "prearm-rsi";

export type RuleIntent = "review" | "swing-sell" | "swing-buy";

export type MarketRule = {
  id: string;
  kind: RuleKind;
  /** Yahoo / tape symbol this rule applies to. */
  symbol: string;
  /** RSI threshold (overbought ≥, oversold ≤, pre-arm distance). */
  threshold: number;
  intent: RuleIntent;
  /** Only fire swing intents when the name is marked conviction. */
  convictionOnly: boolean;
  enabled: boolean;
};

export type RuleHit = {
  ruleId: string;
  kind: RuleKind;
  symbol: string;
  intent: RuleIntent;
  why: string;
  /** Observed value that tripped the rule (e.g. RSI). */
  observed: number | null;
  threshold: number;
};

export type RulesContext = {
  /** Symbols opted into conviction swings. */
  convictionSymbols: string[];
  /** RSI points before threshold to suggest pre-arming clearance. */
  preArmRsiDistance: number;
};

export const DEFAULT_CONVICTION_RULES = (symbol: string): MarketRule[] => [
  {
    id: `${symbol}-rsi-sell`,
    kind: "rsi-overbought",
    symbol,
    threshold: 70,
    intent: "swing-sell",
    convictionOnly: true,
    enabled: true,
  },
  {
    id: `${symbol}-rsi-buy`,
    kind: "rsi-oversold",
    symbol,
    threshold: 35,
    intent: "swing-buy",
    convictionOnly: true,
    enabled: true,
  },
  {
    id: `${symbol}-prearm-sell`,
    kind: "prearm-rsi",
    symbol,
    threshold: 70,
    intent: "review",
    convictionOnly: true,
    enabled: true,
  },
];

function isConviction(symbol: string, ctx: RulesContext): boolean {
  const u = symbol.toUpperCase();
  return ctx.convictionSymbols.some((s) => s.toUpperCase() === u);
}

/**
 * Evaluate rules for one symbol given its tape stats.
 */
export function evaluateRulesForSymbol(
  rules: MarketRule[],
  stats: TapeStats | null,
  ctx: RulesContext,
): RuleHit[] {
  if (!stats) return [];
  const hits: RuleHit[] = [];
  const rsi = stats.rsi14;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.convictionOnly && !isConviction(rule.symbol, ctx)) continue;

    if (rule.kind === "rsi-overbought" && rsi != null && rsi >= rule.threshold) {
      hits.push({
        ruleId: rule.id,
        kind: rule.kind,
        symbol: rule.symbol,
        intent: rule.intent,
        observed: rsi,
        threshold: rule.threshold,
        why: `Daily RSI ${rsi.toFixed(0)} is at or above ${rule.threshold} — swing-sell zone for the conviction slice.`,
      });
    }

    if (rule.kind === "rsi-oversold" && rsi != null && rsi <= rule.threshold) {
      hits.push({
        ruleId: rule.id,
        kind: rule.kind,
        symbol: rule.symbol,
        intent: rule.intent,
        observed: rsi,
        threshold: rule.threshold,
        why: `Daily RSI ${rsi.toFixed(0)} is at or below ${rule.threshold} — swing buy-back zone.`,
      });
    }

    if (
      rule.kind === "below-ma50" &&
      stats.trend.above50 === false &&
      rule.intent === "swing-sell"
    ) {
      hits.push({
        ruleId: rule.id,
        kind: rule.kind,
        symbol: rule.symbol,
        intent: rule.intent,
        observed: stats.lastClose,
        threshold: rule.threshold,
        why: "Close is below the 50-day average after an extended run — review the swing slice.",
      });
    }

    if (rule.kind === "prearm-rsi" && rsi != null) {
      const dist = ctx.preArmRsiDistance;
      const near =
        rsi >= rule.threshold - dist && rsi < rule.threshold;
      if (near) {
        hits.push({
          ruleId: rule.id,
          kind: rule.kind,
          symbol: rule.symbol,
          intent: "review",
          observed: rsi,
          threshold: rule.threshold,
          why: `RSI ${rsi.toFixed(0)} is within ${dist} points of the sell zone (${rule.threshold}) — the opted-in slice is approaching a swing check.`,
        });
      }
    }
  }

  return hits;
}

/** Evaluate a book of symbol → stats maps. */
export function evaluateRules(
  rules: MarketRule[],
  tapeBySymbol: Record<string, TapeStats | null | undefined>,
  ctx: RulesContext,
): RuleHit[] {
  const bySym = new Map<string, MarketRule[]>();
  for (const r of rules) {
    const list = bySym.get(r.symbol) ?? [];
    list.push(r);
    bySym.set(r.symbol, list);
  }
  const hits: RuleHit[] = [];
  for (const [symbol, symRules] of bySym) {
    hits.push(
      ...evaluateRulesForSymbol(symRules, tapeBySymbol[symbol] ?? null, ctx),
    );
  }
  return hits;
}
