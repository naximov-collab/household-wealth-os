/**
 * Holding steelman pack — structured facts for rules-based and LLM steelman.
 * Uses weights and tape stats, not account names or £ amounts in the pack.
 */

import {
  DEFAULT_CONVICTION_RULES,
  evaluateRulesForSymbol,
  ruleIntentLabel,
  scoutFundamentalsLabel,
  type ScoutSnapshot,
  type TapeStats,
} from "@investment-tracker/engine";
import type { CoachPack } from "@/features/settings/lib/aiProviderStore";
import type { ThesisNote } from "@/features/markets/lib/insightsStore";
import type { JournalEntry } from "@/features/markets/lib/journalStore";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";

export type NewsHeadline = {
  title: string;
  url: string;
  publishedAt: string;
  /** supports | challenges | neutral — rules-based tag from title keywords. */
  tag: "supports" | "challenges" | "neutral";
};

export type RulesSteelman = {
  bull: string[];
  bear: string[];
  mindChangers: string[];
  thesisDrift: string | null;
};

export function buildHoldingSteelmanPack(args: {
  asOf: string;
  symbol: string;
  displayName: string;
  stats: TapeStats | null;
  bookWeightPct: number | null;
  conviction: boolean;
  thesis: ThesisNote | null;
  ruleHits: ReturnType<typeof evaluateRulesForSymbol>;
  lastJournal: JournalEntry | null;
  news: NewsHeadline[];
}): CoachPack {
  const sections: CoachPack["sections"] = [];

  const tapeBullets: string[] = [];
  if (args.stats?.rsi14 != null) {
    tapeBullets.push(`RSI ${args.stats.rsi14.toFixed(0)}`);
  }
  if (args.stats?.change1m != null) {
    tapeBullets.push(`1M change: ${args.stats.change1m.toFixed(1)}%`);
  }
  if (args.stats?.change1y != null) {
    tapeBullets.push(`1Y change: ${args.stats.change1y.toFixed(1)}%`);
  }
  if (args.stats?.trend.above50 != null) {
    tapeBullets.push(
      `Price ${args.stats.trend.above50 ? "above" : "below"} 50-day MA`,
    );
  }
  if (args.stats?.trend.above200 != null) {
    tapeBullets.push(
      `Price ${args.stats.trend.above200 ? "above" : "below"} 200-day MA`,
    );
  }
  if (tapeBullets.length > 0) {
    sections.push({ title: "Price history", bullets: tapeBullets });
  }

  const positionBullets: string[] = [
    args.conviction
      ? "Conviction swing slice enabled in investment policy"
      : "Long-term hold — no swing slice in policy",
  ];
  if (args.bookWeightPct != null && args.bookWeightPct > 0) {
    positionBullets.push(`Book weight ~${args.bookWeightPct.toFixed(1)}%`);
  }
  sections.push({ title: "Your stance", bullets: positionBullets });

  if (args.thesis?.note || args.thesis?.status) {
    sections.push({
      title: "Thesis note",
      bullets: [
        `Status: ${args.thesis.status ?? "unset"}`,
        args.thesis.note.trim() || "(no note text)",
      ],
    });
  }

  if (args.ruleHits.length > 0) {
    sections.push({
      title: "Swing checks",
      bullets: args.ruleHits.map((h) => `${ruleIntentLabel(h.intent)}: ${h.why}`),
    });
  }

  if (args.lastJournal) {
    sections.push({
      title: "Last decision",
      bullets: [
        `${args.lastJournal.action} · ${args.lastJournal.createdAt.slice(0, 10)}`,
        args.lastJournal.thesis || "(no thesis line)",
        args.lastJournal.invalidation
          ? `Invalidation: ${args.lastJournal.invalidation}`
          : "No invalidation recorded",
        args.lastJournal.expectedOutcome
          ? `Expected: ${args.lastJournal.expectedOutcome}`
          : "No expected outcome recorded",
      ],
    });
  }

  if (args.news.length > 0) {
    sections.push({
      title: "Recent headlines",
      bullets: args.news.slice(0, 5).map(
        (n) => `[${n.tag}] ${n.title}`,
      ),
    });
  }

  return {
    asOf: args.asOf,
    headline: `${args.displayName} (${args.symbol}) — for and against`,
    sections,
  };
}

export function buildRulesSteelman(args: {
  stats: TapeStats | null;
  conviction: boolean;
  thesis: ThesisNote | null;
  ruleHits: ReturnType<typeof evaluateRulesForSymbol>;
  bookWeightPct: number | null;
}): RulesSteelman {
  const bull: string[] = [];
  const bear: string[] = [];
  const mindChangers: string[] = [];

  if (args.thesis?.status === "intact") {
    bull.push("You marked the thesis intact — the default is hold.");
  }
  if (args.conviction) {
    bull.push(
      "Conviction swing is on — only the policy slice can trade; core stays.",
    );
  }
  if (args.stats?.trend.above200 === true) {
    bull.push("Price is above the 200-day average — primary uptrend intact.");
  } else if (args.stats?.trend.above50 === true) {
    bull.push("Price is above the 50-day average — medium-term trend supportive.");
  }
  if (args.stats?.change1y != null && args.stats.change1y > 0) {
    bull.push(`Up ${args.stats.change1y.toFixed(0)}% over a year.`);
  }
  if (args.bookWeightPct != null && args.bookWeightPct >= 25) {
    bull.push(
      `A ${args.bookWeightPct.toFixed(0)}% book weight can be deliberate concentration — eyes open, not an order.`,
    );
  }

  if (args.thesis?.status === "weakening") {
    bear.push("Thesis marked weakening — review whether the original case still holds.");
  }
  if (args.thesis?.status === "broken") {
    bear.push("Thesis marked broken — decide whether to hold, trim, or exit with a plan.");
  }
  if (args.stats?.rsi14 != null && args.stats.rsi14 >= 70) {
    bear.push(
      `RSI ${args.stats.rsi14.toFixed(0)} — stretched on daily prices.`,
    );
  }
  if (args.stats?.trend.above50 === false) {
    bear.push("Price is below the 50-day average — medium-term trend has softened.");
  }
  if (args.stats?.change1m != null && args.stats.change1m < -8) {
    bear.push(`Down ${Math.abs(args.stats.change1m).toFixed(0)}% in the last month.`);
  }
  for (const h of args.ruleHits.slice(0, 2)) {
    bear.push(`${ruleIntentLabel(h.intent)}: ${h.why}`);
  }

  if (bull.length === 0) {
    bull.push("No strong bull signals in the prices — long-term hold is still the default stance.");
  }
  if (bear.length === 0) {
    bear.push("No urgent bear signals — still worth a periodic review.");
  }

  mindChangers.push(
    "What fact would make you trim or exit, and what would you do with the proceeds?",
  );
  mindChangers.push(
    "If the thesis note is more than six months old, does it still describe why you hold?",
  );
  if (args.ruleHits.length > 0) {
    mindChangers.push(
      "Does the rule hit match what you wrote when you logged the decision?",
    );
  }

  let thesisDrift: string | null = null;
  if (args.thesis?.status === "weakening" || args.thesis?.status === "broken") {
    thesisDrift = `Thesis is ${args.thesis.status} — compare your note to today's prices and rules.`;
  } else if (
    args.thesis?.status === "intact" &&
    args.stats?.change1m != null &&
    args.stats.change1m < -12
  ) {
    thesisDrift =
      "Thesis is intact but the price is down sharply this month — worth a deliberate re-read of your note.";
  } else if (args.ruleHits.length > 0 && args.thesis?.status === "intact") {
    thesisDrift =
      "Rules are firing while thesis stays intact — confirm the swing slice plan still matches your note.";
  }

  return { bull, bear, mindChangers, thesisDrift };
}

export function evaluateRulesForHolding(
  symbol: string,
  stats: TapeStats | null,
): ReturnType<typeof evaluateRulesForSymbol> {
  const policy = loadMarketPolicy();
  return evaluateRulesForSymbol(
    DEFAULT_CONVICTION_RULES(symbol.toUpperCase()),
    stats,
    {
      convictionSymbols: policy.convictionSymbols,
      preArmRsiDistance: policy.preArmRsiDistance,
    },
  );
}

export function tagNewsHeadline(title: string): NewsHeadline["tag"] {
  const t = title.toLowerCase();
  const challengeWords =
    /\b(fall|falls|fell|drop|drops|slump|cut|cuts|miss|misses|downgrade|warn|warning|lawsuit|probe|decline|loss|bear|sell)\b/g;
  const supportWords =
    /\b(rise|rises|rose|surge|beat|beats|upgrade|record|growth|profit|buy|bull|raise|raises)\b/g;
  const challenge = (t.match(challengeWords) ?? []).length;
  const support = (t.match(supportWords) ?? []).length;
  if (challenge > support) return "challenges";
  if (support > challenge) return "supports";
  return "neutral";
}

/** Scout candidate steelman — study name, not a held position. */
export function buildScoutSteelmanPack(args: {
  asOf: string;
  symbol: string;
  displayName: string;
  scoutWhy: string;
  rsi: number | null;
  drawdownFromHigh: number | null;
  growth: number | null;
  quality: number | null;
  fundamentalsSource?: ScoutSnapshot["fundamentalsSource"];
  conditionsSummary: string;
  conditionsReady: boolean;
  news: NewsHeadline[];
  /** Demo uses curated Scout fixtures; Live overlays Yahoo tape when available. */
  isDemo: boolean;
}): CoachPack {
  const sections: CoachPack["sections"] = [
    {
      title: "Ideas context",
      bullets: [
        "Candidate to study — not in the book yet",
        args.scoutWhy || "On the Ideas shortlist or watchlist",
        args.conditionsReady
          ? "Every watch check is true — the watchlist marks this name ready"
          : `Entry conditions: ${args.conditionsSummary || "none set"}`,
      ],
    },
  ];

  const tape: string[] = [];
  if (args.rsi != null) tape.push(`RSI ${args.rsi.toFixed(0)}`);
  if (args.drawdownFromHigh != null) {
    tape.push(
      `${(args.drawdownFromHigh * 100).toFixed(0)}% below the year high`,
    );
  }
  if (args.growth != null) {
    tape.push(
      args.fundamentalsSource === "frames"
        ? `Turnover ${(args.growth * 100).toFixed(0)} — revenue divided by assets for that period`
        : `Growth score ${(args.growth * 100).toFixed(0)}`,
    );
  }
  if (args.quality != null) {
    tape.push(
      `Quality score ${(args.quality * 100).toFixed(0)} (${scoutFundamentalsLabel(args.fundamentalsSource)})`,
    );
  }
  if (tape.length > 0) {
    sections.push({
      title: args.isDemo ? "Demo snapshot" : "Price history",
      bullets: tape,
    });
  }

  if (args.news.length > 0) {
    sections.push({
      title: "Recent headlines",
      bullets: args.news.slice(0, 5).map((n) => `[${n.tag}] ${n.title}`),
    });
  }

  return {
    asOf: args.asOf,
    headline: `${args.displayName} (${args.symbol}) — for and against`,
    sections,
  };
}

export function buildScoutRulesSteelman(args: {
  rsi: number | null;
  drawdownFromHigh: number | null;
  growth: number | null;
  quality: number | null;
  fundamentalsSource?: ScoutSnapshot["fundamentalsSource"];
  conditionsReady: boolean;
  scoutWhy: string;
  isDemo: boolean;
}): RulesSteelman {
  const bull: string[] = [];
  const bear: string[] = [];
  const mindChangers: string[] = [];
  const tapeLabel = args.isDemo ? "demo snapshot" : "price history";
  const fundLabel = scoutFundamentalsLabel(args.fundamentalsSource);

  if (args.quality != null && args.quality >= 0.75) {
    bull.push(
      `Quality score is strong on the ${tapeLabel} (${fundLabel}) — worth a deep read before any deploy.`,
    );
  }
  if (args.growth != null && args.growth >= 0.65) {
    bull.push(
      args.fundamentalsSource === "frames"
        ? "Turnover — one period of revenue divided by assets — supports the Ideas lens match."
        : "Growth score supports the Ideas lens match.",
    );
  }
  if (args.conditionsReady) {
    bull.push("Watch conditions are met — this is a study moment, not a buy signal.");
  }
  if (args.drawdownFromHigh != null && args.drawdownFromHigh >= 0.25) {
    bull.push(
      `${(args.drawdownFromHigh * 100).toFixed(0)}% below the year high — the fallen-angel lens may apply.`,
    );
  }

  if (args.rsi != null && args.rsi >= 65) {
    bear.push(
      `RSI ${args.rsi.toFixed(0)} — not cheap on recent strength alone.`,
    );
  }
  if (args.rsi != null && args.rsi <= 30) {
    bear.push(
      `RSI ${args.rsi.toFixed(0)} — weak prices can stay weak; confirm the thesis.`,
    );
  }
  if (!args.conditionsReady) {
    bear.push("Watch conditions not met yet — Ideas added it to study, not to chase.");
  }
  if (args.scoutWhy.toLowerCase().includes("overlap")) {
    bear.push("May overlap an existing book cluster — check concentration before adding.");
  }

  if (bull.length === 0) {
    bull.push("On the shortlist for a reason — read the Holding chart and fact sheet before deciding.");
  }
  if (bear.length === 0) {
    bear.push(
      `No red flags on the ${tapeLabel} — still write a pre-mortem before buying.`,
    );
  }

  if (
    (args.quality != null || args.growth != null) &&
    args.fundamentalsSource !== "frames"
  ) {
    mindChangers.push(
      "Quality and growth here are a study seed — not filed fundamentals. A high Match is not an SEC read.",
    );
  }
  mindChangers.push(
    "What would make you add this name versus passing, and how would it change book concentration?",
  );
  mindChangers.push(
    "If deploy cash is limited this month, does this beat trimming or adding to a conviction name?",
  );
  mindChangers.push(
    "Log a decision before any trade — what would prove you wrong in six months?",
  );

  const thesisDrift = args.conditionsReady
    ? "Checks passed — open the chart, then decide whether to log a study note or pass."
    : null;

  return { bull, bear, mindChangers, thesisDrift };
}
