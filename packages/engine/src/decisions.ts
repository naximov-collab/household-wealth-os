/**
 * The weekly decision card: at most a few actions, each from a rule Alex set
 * or a signal with tested evidence. Pure; the browser supplies the facts.
 *
 * Precedence: buy-backs owed, then thesis reviews, then swing trims and tested
 * add/exit signals, then the monthly tiny-positions prompt. A position is never
 * flagged for its size. A signal without passing evidence is context only.
 */

import type { SwingRule, SwingRuleNow } from "./swingRule.js";

export type DecisionKind = "buy-back" | "review" | "swing-trim" | "add" | "exit" | "decide-tail";

export type DecisionBadge = "your-rule" | "tested-edge";

export type DecisionAccount = { owner: string; account: string; valueGbp: number };

export type DecisionHolding = {
  /** Tape ticker when known. */
  symbol: string | null;
  name: string;
  /** Value across the household. */
  valueGbp: number;
  accounts: DecisionAccount[];
};

export type SwingEvidenceFacts = {
  /** Across the list for this rule; null when the rule was not measured. */
  rule: { open: boolean; n: number; mean: number | null; t: number | null } | null;
  /** This holding's own swings under the rule. */
  name: { n: number; mean: number | null; win: number | null } | null;
};

export type DecisionSignal = {
  symbol: string;
  side: "add" | "exit";
  label: string;
  why: string;
  /** Published evidence passed. */
  open: boolean;
};

export type OpenSwing = {
  symbol: string;
  name: string;
  soldDay: string;
  soldPrice: number;
  amountGbp: number;
  owner: string;
  account: string;
};

export type DecisionInput = {
  /** YYYY-MM-DD. */
  today: string;
  holdings: DecisionHolding[];
  policy: {
    actionsPerWeek: number;
    tailPct: number;
    tailPrompt: boolean;
    swingSlicePct: number;
    swing: SwingRule;
  };
  /** Ticker → where the swing rule stands on the latest daily bars. */
  swingNow: Record<string, SwingRuleNow>;
  /** Ticker → swing evidence for the policy's rule. */
  swingEvidence: Record<string, SwingEvidenceFacts>;
  /** Thesis reviews due, from the journal. */
  reviews: Array<{ id: string; symbol: string | null; name: string; why: string }>;
  signals: DecisionSignal[];
  /** Swing trims marked done and not yet bought back. */
  openSwings: OpenSwing[];
  /** Keys shown last time (keeps a trim on while RSI hovers just under the line). */
  previousKeys: string[];
  /** Done, snoozed or dismissed: hidden until the day given. */
  hidden: Array<{ key: string; until: string }>;
};

export type Decision = {
  key: string;
  kind: DecisionKind;
  badge: DecisionBadge;
  symbol: string | null;
  name: string;
  /** Pounds the action moves, when it has a size. */
  amountGbp: number | null;
  /** Where to place it: the account holding most of the name. */
  owner: string | null;
  account: string | null;
  /** Price on the day it was suggested (for the forward log). */
  price: number | null;
  why: string;
};

/** Which way an untested reading points: "up" (towards adding), "weak" (towards selling). */
export type DecisionLean = "up" | "weak";

export type DecisionContext = { symbol: string; label: string; why: string; lean?: DecisionLean };

export type DecisionShape = {
  totalGbp: number;
  /** Largest names first: name and share of the household book. */
  top: Array<{ name: string; symbol: string | null; weight: number }>;
  rest: { count: number; weight: number };
  tail: { count: number; weight: number; names: string[] };
  /** 1 / Σw²: how many equal-sized bets the book behaves like. */
  effectiveBets: number;
};

export type HoldingStatusKind = "action" | "review" | "watch" | "ok";

/** One row per holding: the single thing to know about it this week. */
export type HoldingStatus = {
  symbol: string | null;
  name: string;
  /** Share of the household book. */
  weight: number;
  status: HoldingStatusKind;
  note: string;
  /** For a hold: which way the untested readings lean, when they agree. */
  lean: DecisionLean | null;
};

export type DecisionBoard = {
  actions: Decision[];
  /** Actions over the weekly budget: they wait. */
  waiting: number;
  /** Signals and rule readings that are not actions, by holding. */
  context: DecisionContext[];
  allClear: boolean;
  shape: DecisionShape;
  /** Every holding, most pressing first, then largest. */
  holdings: HoldingStatus[];
};

const PRIORITY: Record<DecisionKind, number> = {
  "buy-back": 0,
  review: 1,
  "swing-trim": 2,
  exit: 2,
  add: 3,
  "decide-tail": 4,
};

/** A trim stays on until RSI is this many points back under the sell line. */
const SWING_CLEAR_POINTS = 5;
const TOP_NAMES = 5;
const MIN_NAME_SWINGS = 5;

function pct(fraction: number, digits = 1): string {
  const v = (Math.abs(fraction) * 100).toFixed(digits);
  return fraction < 0 ? `−${v}%` : `${v}%`;
}

function mainAccount(h: DecisionHolding): DecisionAccount | null {
  return h.accounts.reduce<DecisionAccount | null>((best, a) => (!best || a.valueGbp > best.valueGbp ? a : best), null);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function decisionShape(holdings: DecisionHolding[], tailPct: number): DecisionShape {
  const live = holdings.filter((h) => h.valueGbp > 0);
  const totalGbp = live.reduce((a, h) => a + h.valueGbp, 0);
  if (!(totalGbp > 0)) {
    return { totalGbp: 0, top: [], rest: { count: 0, weight: 0 }, tail: { count: 0, weight: 0, names: [] }, effectiveBets: 0 };
  }
  const weighted = live
    .map((h) => ({ name: h.name, symbol: h.symbol, weight: h.valueGbp / totalGbp }))
    .sort((a, b) => b.weight - a.weight);
  const top = weighted.slice(0, TOP_NAMES);
  const rest = weighted.slice(TOP_NAMES);
  const tail = weighted.filter((w) => w.weight < tailPct);
  return {
    totalGbp,
    top,
    rest: { count: rest.length, weight: rest.reduce((a, w) => a + w.weight, 0) },
    tail: { count: tail.length, weight: tail.reduce((a, w) => a + w.weight, 0), names: tail.map((w) => w.name) },
    effectiveBets: 1 / weighted.reduce((a, w) => a + w.weight * w.weight, 0),
  };
}

/** Why the swing rule is or isn't an action today, in one line. */
function swingEvidenceLine(name: string, facts: SwingEvidenceFacts | undefined): string {
  const own = facts?.name;
  const rule = facts?.rule;
  const parts: string[] = [];
  if (own && own.n > 0 && own.mean != null) {
    parts.push(
      `on ${name}, ${own.n} past swings ${own.mean >= 0 ? "gained" : "lost"} ${pct(Math.abs(own.mean))} each after costs` +
        (own.win != null ? `, ${Math.round(own.win * 100)}% ended ahead` : ""),
    );
  } else {
    parts.push(`${name} has no past swings under this rule`);
  }
  if (rule && rule.mean != null) {
    parts.push(`across ${rule.n.toLocaleString("en-GB")} past swings on the list, ${rule.mean >= 0 ? "gained" : "lost"} ${pct(Math.abs(rule.mean))} a swing after costs`);
  } else {
    parts.push("this exact rule has not been tested across the list");
  }
  return parts.join("; ");
}

function swingPays(facts: SwingEvidenceFacts | undefined): boolean {
  const rule = facts?.rule;
  const own = facts?.name;
  return Boolean(
    rule?.open &&
      rule.mean != null &&
      rule.mean > 0 &&
      own &&
      own.n >= MIN_NAME_SWINGS &&
      own.mean != null &&
      own.mean > 0,
  );
}

export function buildDecisions(input: DecisionInput): DecisionBoard {
  const { policy } = input;
  const shape = decisionShape(input.holdings, policy.tailPct);
  const hidden = new Map(input.hidden.map((h) => [h.key, h.until]));
  const isHidden = (key: string) => {
    const until = hidden.get(key);
    return until != null && until > input.today;
  };
  const previous = new Set(input.previousKeys);
  const bySymbol = new Map<string, DecisionHolding>();
  for (const h of input.holdings) if (h.symbol) bySymbol.set(h.symbol.toUpperCase(), h);
  const candidates: Decision[] = [];
  const context: DecisionContext[] = [];

  // 1. Buy-backs owed on swings already sold.
  for (const s of input.openSwings) {
    const sym = s.symbol.toUpperCase();
    const now = input.swingNow[sym];
    const sessions = daysBetween(s.soldDay, input.today) * (5 / 7);
    const due = Boolean(now?.backSignal) || sessions >= policy.swing.maxDays;
    if (!due) continue;
    const price = now?.lastClose ?? null;
    const change = price != null && s.soldPrice > 0 ? s.soldPrice / price - 1 : null;
    candidates.push({
      key: `buy-back:${sym}:${s.soldDay}`,
      kind: "buy-back",
      badge: "your-rule",
      symbol: sym,
      name: s.name,
      amountGbp: s.amountGbp,
      owner: s.owner,
      account: s.account,
      price,
      why:
        (now?.backSignal
          ? `RSI ${now.rsi?.toFixed(0) ?? "?"} is at or under your buy-back line of ${policy.swing.backRsi}.`
          : `${policy.swing.maxDays} sessions since the sale: your rule buys back now.`) +
        (change != null
          ? ` At today's price the money buys about ${pct(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} shares than you sold, before costs.`
          : ""),
    });
  }

  // 2. Thesis reviews due.
  for (const r of input.reviews) {
    candidates.push({
      key: `review:${r.id}`,
      kind: "review",
      badge: "your-rule",
      symbol: r.symbol,
      name: r.name,
      amountGbp: null,
      owner: null,
      account: null,
      price: null,
      why: r.why,
    });
  }

  // 3. Swing trims and tested signals, with mixed signals cancelling.
  const sells = new Set<string>();
  const buys = new Set<string>();
  const tradeCandidates: Decision[] = [];
  const openSwingSymbols = new Set(input.openSwings.map((s) => s.symbol.toUpperCase()));
  for (const h of input.holdings) {
    const sym = h.symbol?.toUpperCase();
    if (!sym || openSwingSymbols.has(sym)) continue;
    const now = input.swingNow[sym];
    if (!now || now.rsi == null) continue;
    const key = `swing-trim:${sym}`;
    const kept = previous.has(key) && now.rsi >= policy.swing.sellRsi - SWING_CLEAR_POINTS;
    if (!now.sellSignal && !kept) continue;
    const facts = input.swingEvidence[sym];
    const line = swingEvidenceLine(h.name, facts);
    if (!swingPays(facts)) {
      context.push({
        symbol: sym,
        label: `RSI ${now.rsi.toFixed(0)}: your swing line`,
        lean: "weak",
        why: `Daily RSI is at or over ${policy.swing.sellRsi}. Selling a slice here and buying back lower: ${line}. Shown for context, not as an action.`,
      });
      continue;
    }
    const account = mainAccount(h);
    sells.add(sym);
    tradeCandidates.push({
      key,
      kind: "swing-trim",
      badge: "tested-edge",
      symbol: sym,
      name: h.name,
      amountGbp: Math.round(h.valueGbp * policy.swingSlicePct),
      owner: account?.owner ?? null,
      account: account?.account ?? null,
      price: now.lastClose,
      why: `Daily RSI ${now.rsi.toFixed(0)} is at or over ${policy.swing.sellRsi}. Sell ${Math.round(policy.swingSlicePct * 100)}% and buy back at RSI ${policy.swing.backRsi} or after ${policy.swing.maxDays} sessions: ${line}.`,
    });
  }
  for (const s of input.signals) {
    const sym = s.symbol.toUpperCase();
    const h = bySymbol.get(sym);
    if (!s.open) {
      context.push({ symbol: sym, label: `Watch: ${s.label}`, why: s.why, lean: s.side === "add" ? "up" : "weak" });
      continue;
    }
    (s.side === "add" ? buys : sells).add(sym);
    const account = h ? mainAccount(h) : null;
    tradeCandidates.push({
      key: `${s.side}:${sym}`,
      kind: s.side,
      badge: "tested-edge",
      symbol: sym,
      name: h?.name ?? sym,
      amountGbp: null,
      owner: account?.owner ?? null,
      account: account?.account ?? null,
      price: input.swingNow[sym]?.lastClose ?? null,
      why: s.why,
    });
  }
  for (const c of tradeCandidates) {
    const sym = c.symbol ?? "";
    if (sells.has(sym) && buys.has(sym)) {
      if (!context.some((x) => x.symbol === sym && x.label === "Mixed signals")) {
        context.push({ symbol: sym, label: "Mixed signals", why: "Tested signals point both ways this week, so neither is an action." });
      }
      continue;
    }
    candidates.push(c);
  }

  // 4. Tiny positions, one grouped prompt a month.
  if (policy.tailPrompt && shape.tail.count > 0) {
    candidates.push({
      key: `decide-tail:${input.today.slice(0, 7)}`,
      kind: "decide-tail",
      badge: "your-rule",
      symbol: null,
      name: `${shape.tail.count} tiny position${shape.tail.count === 1 ? "" : "s"}`,
      amountGbp: Math.round(shape.tail.weight * shape.totalGbp),
      owner: null,
      account: null,
      price: null,
      why: `Each is under ${pct(policy.tailPct)} of the household book (${shape.tail.names.slice(0, 6).join(", ")}${shape.tail.count > 6 ? ", …" : ""}). Decide for each: is the reason you bought it still true? Top it up to matter, or clear it.`,
    });
  }

  const visible = candidates
    .filter((c) => !isHidden(c.key))
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || (b.amountGbp ?? 0) - (a.amountGbp ?? 0) || a.key.localeCompare(b.key));
  const budget = Math.max(1, Math.floor(policy.actionsPerWeek));
  const actions = visible.slice(0, budget);
  return {
    actions,
    waiting: visible.length - actions.length,
    context,
    allClear: actions.length === 0,
    shape,
    holdings: holdingStatuses(input.holdings, shape.totalGbp, policy.tailPct, actions, visible.slice(budget), context),
  };
}

const STATUS_ORDER: Record<HoldingStatusKind, number> = { action: 0, review: 1, watch: 2, ok: 3 };

const ACTION_NOTE: Record<DecisionKind, string> = {
  "buy-back": "Buy back the swing slice",
  review: "Thesis review due",
  "swing-trim": "Swing trim",
  add: "Top up",
  exit: "Exit",
  "decide-tail": "Tiny position: commit or clear",
};

function holdingStatuses(
  holdings: DecisionHolding[],
  totalGbp: number,
  tailPct: number,
  actions: Decision[],
  waiting: Decision[],
  context: DecisionContext[],
): HoldingStatus[] {
  const out = holdings
    .filter((h) => h.valueGbp > 0)
    .map((h): HoldingStatus => {
      const sym = h.symbol?.toUpperCase() ?? null;
      const weight = totalGbp > 0 ? h.valueGbp / totalGbp : 0;
      const base = { symbol: sym, name: h.name, weight };
      const own = (d: Decision) => (sym != null && d.symbol === sym) || (d.kind === "decide-tail" && weight < tailPct);
      const ctx = sym ? context.filter((c) => c.symbol === sym) : [];
      const leans = new Set(ctx.map((c) => c.lean).filter((l): l is DecisionLean => l != null));
      const lean = leans.size === 1 ? [...leans][0]! : null;
      const action = actions.find(own);
      if (action) {
        return {
          ...base,
          status: action.kind === "review" || action.kind === "decide-tail" ? "review" : "action",
          note: ACTION_NOTE[action.kind],
          lean,
        };
      }
      const later = waiting.find(own);
      if (later) return { ...base, status: "review", note: `${ACTION_NOTE[later.kind]} (next week)`, lean };
      if (ctx.length > 0) return { ...base, status: "watch", note: ctx.map((c) => c.label).join("; "), lean };
      return { ...base, status: "ok", note: "Nothing this week", lean: null };
    });
  return out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.weight - a.weight);
}
