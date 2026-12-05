/**
 * Plain words for the coin trend rules (scripts/coin-lab.mjs): where a coin
 * stands against its trend line, and what selling below it and buying back
 * above it has done to the number of coins. A fact and its record, never a
 * buy or sell instruction.
 */

import { VERDICT_LABEL } from "@/features/markets/lib/evidenceCopy";
import type { CoinLab, CoinRule } from "@/features/markets/lib/scoutCandleTypes";
import { formatDateShort, gbp } from "@/shared/format";

/** The rule each Crypto card quotes. */
const CARD_RULE: CoinRule["id"] = "sma200";

export function coinRuleFor(lab: CoinLab | null | undefined, symbol: string, rule: CoinRule["id"] = CARD_RULE): CoinRule | null {
  const coin = lab?.coins.find((c) => c.symbol === symbol.toUpperCase());
  return coin?.rules.find((r) => r.id === rule) ?? null;
}

/** "Below its 200-day average since 12 Nov (£45,814 against £53,412)" */
export function trendLine(rule: CoinRule): string | null {
  const now = rule.now;
  if (!now) return null;
  const side = now.in ? "Above" : "Below";
  return `${side} its ${rule.name} since ${formatDateShort(now.since)} (${gbp(now.close, 0)} against ${gbp(now.average, 0)})`;
}

/** The record headline: proven, or fewer coins than holding, or not proven. */
export function trendVerdict(rule: CoinRule): string {
  const bt = rule.backtest;
  if (!bt) return "Not tested yet";
  if (bt.proven) return VERDICT_LABEL.proven;
  if (bt.coinsVsHold < 1) return "Has left fewer coins than holding";
  return VERDICT_LABEL.unproven;
}

const times = (v: number) => `${v.toFixed(2)}×`;

/**
 * "Over 11.7 years, selling below the line and buying back above it ended with
 * 0.72× the coins of simply holding; ahead in 9 of 45 quarters, level in 15."
 */
export function trendRecord(rule: CoinRule, cost: number): string | null {
  const bt = rule.backtest;
  if (!bt) return null;
  const costText = cost > 0 ? ` Assumes ${(cost * 100).toFixed(2).replace(/0$/, "")}% each way; every sale is taxable.` : "";
  return (
    `Over ${bt.years.toFixed(0)} years, selling below the line and buying back above it ended with ${times(bt.coinsVsHold)} ` +
    `the coins of simply holding; ahead in ${bt.ahead} of ${bt.quarters} quarters, level in ${bt.level}, behind in ${bt.behind}.` +
    costText
  );
}
