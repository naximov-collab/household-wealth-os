/**
 * The weekly decision card's memory, synced across devices:
 * - every action it showed (the forward log: date, price, amount, reason), so
 *   past suggestions can be scored against what happened next;
 * - what Alex marked done, snoozed or dismissed (hidden until a date);
 * - swing slices sold and not yet bought back.
 */

import { useCallback, useEffect, useState } from "react";
import type { Decision, OpenSwing } from "@investment-tracker/engine";
import { defineBag, onBagsChange } from "@/features/sync/bagStore";
import { newJournalId, type JournalAction, type JournalEntry } from "@/features/markets/lib/journalStore";

const DECISION_LOG_KEY = "wealth-os-decision-log-v1";

export type DecisionStatus = "shown" | "done" | "snoozed" | "dismissed";

export type DecisionLogEntry = {
  key: string;
  day: string;
  kind: Decision["kind"];
  symbol: string | null;
  name: string;
  amountGbp: number | null;
  price: number | null;
  why: string;
  status: DecisionStatus;
  statusDay: string | null;
};

export type DecisionLogFile = {
  entries: DecisionLogEntry[];
  hidden: Array<{ key: string; until: string }>;
  openSwings: OpenSwing[];
  /** Keys on the card last time it was built. */
  lastKeys: string[];
};

/** Keep about two years of weekly suggestions. */
const MAX_ENTRIES = 400;
const SNOOZE_DAYS = 7;
const HIDE_DAYS = 30;

function emptyLog(): DecisionLogFile {
  return { entries: [], hidden: [], openSwings: [], lastKeys: [] };
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const KINDS = new Set(["buy-back", "review", "swing-trim", "add", "exit", "decide-tail"]);
const STATUSES = new Set(["shown", "done", "snoozed", "dismissed"]);

function readLog(parsed: Record<string, unknown>): DecisionLogFile | null {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []) as Record<string, unknown>[];
  const entries: DecisionLogEntry[] = [];
  for (const e of list(parsed.entries)) {
    const key = str(e.key);
    const day = str(e.day);
    if (!key || !day || !KINDS.has(String(e.kind)) || !STATUSES.has(String(e.status))) continue;
    entries.push({
      key,
      day,
      kind: e.kind as Decision["kind"],
      symbol: str(e.symbol),
      name: str(e.name) ?? key,
      amountGbp: num(e.amountGbp),
      price: num(e.price),
      why: str(e.why) ?? "",
      status: e.status as DecisionStatus,
      statusDay: str(e.statusDay),
    });
  }
  const hidden = list(parsed.hidden)
    .map((h) => ({ key: str(h.key), until: str(h.until) }))
    .filter((h): h is { key: string; until: string } => Boolean(h.key && h.until));
  const openSwings: OpenSwing[] = [];
  for (const s of list(parsed.openSwings)) {
    const symbol = str(s.symbol);
    const soldDay = str(s.soldDay);
    const soldPrice = num(s.soldPrice);
    if (!symbol || !soldDay || soldPrice == null) continue;
    openSwings.push({
      symbol,
      name: str(s.name) ?? symbol,
      soldDay,
      soldPrice,
      amountGbp: num(s.amountGbp) ?? 0,
      owner: str(s.owner) ?? "",
      account: str(s.account) ?? "",
    });
  }
  const lastKeys = Array.isArray(parsed.lastKeys) ? parsed.lastKeys.filter((k): k is string => typeof k === "string") : [];
  return { entries, hidden, openSwings, lastKeys };
}

const decisionLogBag = defineBag<DecisionLogFile>({
  key: DECISION_LOG_KEY,
  empty: emptyLog,
  read: readLog,
});

function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Log newly shown actions once each, and remember what the card showed. */
export function withShown(file: DecisionLogFile, actions: Decision[], today: string): DecisionLogFile {
  const known = new Set(file.entries.map((e) => e.key));
  const fresh = actions
    .filter((a) => !known.has(a.key))
    .map(
      (a): DecisionLogEntry => ({
        key: a.key,
        day: today,
        kind: a.kind,
        symbol: a.symbol,
        name: a.name,
        amountGbp: a.amountGbp,
        price: a.price,
        why: a.why,
        status: "shown",
        statusDay: null,
      }),
    );
  const lastKeys = actions.map((a) => a.key);
  const sameKeys = lastKeys.length === file.lastKeys.length && lastKeys.every((k, i) => k === file.lastKeys[i]);
  if (fresh.length === 0 && sameKeys) return file;
  return { ...file, entries: [...file.entries, ...fresh].slice(-MAX_ENTRIES), lastKeys };
}

/** Done, snoozed or dismissed: hide it, and track a sold swing slice until it is bought back. */
export function withStatus(
  file: DecisionLogFile,
  action: Decision,
  status: Exclude<DecisionStatus, "shown">,
  today: string,
): DecisionLogFile {
  const until = addDays(today, status === "snoozed" ? SNOOZE_DAYS : HIDE_DAYS);
  const entries = file.entries.map((e) => (e.key === action.key ? { ...e, status, statusDay: today } : e));
  const hidden = [...file.hidden.filter((h) => h.key !== action.key && h.until > today), { key: action.key, until }];
  let openSwings = file.openSwings;
  if (status === "done" && action.kind === "swing-trim" && action.symbol && action.price != null) {
    openSwings = [
      ...openSwings.filter((s) => s.symbol !== action.symbol),
      {
        symbol: action.symbol,
        name: action.name,
        soldDay: today,
        soldPrice: action.price,
        amountGbp: action.amountGbp ?? 0,
        owner: action.owner ?? "",
        account: action.account ?? "",
      },
    ];
  }
  if (status === "done" && action.kind === "buy-back" && action.symbol) {
    openSwings = openSwings.filter((s) => s.symbol !== action.symbol);
  }
  return { ...file, entries, hidden, openSwings };
}

const JOURNAL_ACTION: Partial<Record<Decision["kind"], JournalAction>> = {
  "swing-trim": "swing-sell",
  "buy-back": "swing-buy",
  add: "add",
  exit: "sell",
};

/**
 * A trade marked done becomes a Decisions journal entry, so it can be matched
 * to the HL import and graded like any other decision. Reviews and the
 * tiny-positions prompt are not trades and write nothing.
 */
export function journalEntryFor(action: Decision, nowIso: string): JournalEntry | null {
  const journalAction = JOURNAL_ACTION[action.kind];
  if (!journalAction || !action.symbol) return null;
  return {
    id: newJournalId(),
    symbol: action.symbol,
    stockName: action.name,
    owner: action.owner ?? "",
    account: action.account ?? "",
    action: journalAction,
    sizeNote: action.amountGbp != null ? `about £${Math.round(action.amountGbp).toLocaleString("en-GB")}` : "",
    thesis: action.why,
    invalidation: "",
    horizon: action.kind === "swing-trim" ? "Until the buy-back line" : "",
    expectedOutcome: "",
    outcome: "pending",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export type SuggestionScore = {
  key: string;
  name: string;
  kind: Decision["kind"];
  day: string;
  status: DecisionStatus;
  then: number;
  now: number;
  /** Price change since the suggestion, as a fraction. */
  change: number;
  /** Did the price move the way the suggestion needed? */
  rightWay: boolean;
};

/** Suggestions that needed the price to fall (selling now, buying back lower). */
const WANTS_FALL = new Set<Decision["kind"]>(["swing-trim", "exit"]);
const SCORED = new Set<Decision["kind"]>(["swing-trim", "exit", "buy-back", "add"]);

/**
 * How past trade suggestions did since they were shown, whether or not they
 * were acted on: it grades the engine, not the household. Before costs.
 */
export function scoreSuggestions(entries: DecisionLogEntry[], prices: Record<string, number | null>, today: string): SuggestionScore[] {
  const out: SuggestionScore[] = [];
  for (const e of entries) {
    if (!SCORED.has(e.kind) || !e.symbol || e.price == null || !(e.price > 0) || e.day >= today) continue;
    const now = prices[e.symbol];
    if (now == null || !(now > 0)) continue;
    const change = now / e.price - 1;
    out.push({
      key: e.key,
      name: e.name,
      kind: e.kind,
      day: e.day,
      status: e.status,
      then: e.price,
      now,
      change,
      rightWay: WANTS_FALL.has(e.kind) ? change < 0 : change > 0,
    });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}

let demoLog: DecisionLogFile = emptyLog();

export function useDecisionLog(isDemo: boolean): {
  log: DecisionLogFile;
  update: (fn: (file: DecisionLogFile) => DecisionLogFile) => void;
} {
  const [log, setLog] = useState<DecisionLogFile>(() => (isDemo ? demoLog : decisionLogBag.load()));
  useEffect(() => {
    if (isDemo) {
      setLog(demoLog);
      return;
    }
    setLog(decisionLogBag.load());
    return onBagsChange([DECISION_LOG_KEY], () => setLog(decisionLogBag.load()));
  }, [isDemo]);
  const update = useCallback(
    (fn: (file: DecisionLogFile) => DecisionLogFile) => {
      const current = isDemo ? demoLog : decisionLogBag.load();
      const next = fn(current);
      if (next === current) return;
      if (isDemo) demoLog = next;
      else decisionLogBag.save(next);
      setLog(next);
    },
    [isDemo],
  );
  return { log, update };
}
