/**
 * Weekly scan on Scout. The Worker sends an already-expanded list.
 * Which names to show is decided here. No new prices are fetched.
 */

import { evidenceSentence } from "./evidenceCopy";
import { DEMO_COIN_LAB } from "@/features/markets/lib/demoCoinLab";
import { useEffect, useState } from "react";
import { earlyCandleCopy } from "@investment-tracker/engine";
import { apiBase } from "@/shared/apiBase";
import type {
  ScoutCandleEvidence,
  ScoutCandleKind,
  ScoutCandleRow,
  ScoutCandleScan,
  ScoutDailyDivergence,
} from "./scoutCandleTypes";

export type CandleAction = "add" | "wait" | "exit" | "weak" | "new";

type CandlePick = ScoutCandleRow & {
  name: string;
  action: CandleAction;
  label: string;
  sentence: string;
  /** Higher is a stronger match to that action. */
  score: number;
  /** What history says about this verdict, when the backtest is published. */
  evidence?: ScoutCandleEvidence;
  /** Published evidence did not pass: shown as a watch item, not an action. */
  unproven?: boolean;
};


/**
 * One line on what followed this verdict, from the published backtest, e.g.
 * "Not statistically proven to work: since 2017, shares did 2.0% worse than
 * the market on average over the next 26 weeks (2,461 past cases)."
 */
function evidenceLine(ev: ScoutCandleEvidence): string {
  return evidenceSentence({
    verdict: ev.open ? "proven" : "unproven",
    vsMarket: ev.mean,
    window: "26 weeks",
    cases: ev.n,
    since: ev.from,
  });
}

type CandleShortlist = {
  asOf: string;
  scanned: number;
  rows: CandlePick[];
};

/** One screen. Holdings that change the position, then the best new names. */
export const CANDLE_LIST_CAP = 20;

const ACTION_COPY: Record<CandleAction, { label: string; sentence: string }> = {
  add: {
    label: "Room to add",
    sentence: "Turning up, and still well under the multi-year high.",
  },
  wait: {
    label: "Wait to rebuy",
    sentence: "Extended near the multi-year high. The next interesting price is lower.",
  },
  weak: {
    label: "Trend broken",
    sentence: "The weekly trend is broken. Not an instruction to sell.",
  },
  exit: {
    label: "Exit",
    sentence:
      "Price is higher, and weekly RSI has made a lower high more than once. That is weakness under the surface. Not an instruction to sell.",
  },
  new: {
    label: "New",
    sentence: "Turning up off a low, and not at a multi-year high.",
  },
};

/** What the weekly chart says for a name the household already holds. */
export type HeldCandleAction = Exclude<CandleAction, "new"> | "hold";

/**
 * One mapping for held names, shared by Scout and the Crypto page: a turn
 * leaves room to add, a stretch says wait, a lower RSI high says exit, a
 * broken trend says so, and everything else is a plain hold.
 */
function heldCandleAction(kind: ScoutCandleKind): HeldCandleAction {
  if (kind === "turned" || kind === "rebound" || kind === "divergence" || kind === "flag") {
    return "add";
  }
  if (kind === "stretched") return "wait";
  if (kind === "distribution") return "exit";
  if (kind === "broken") return "weak";
  return "hold";
}

const SIGNAL_COPY = {
  divergence: {
    label: "Divergence",
    sentence: "Price has made a lower low more than once, and weekly RSI has made a higher low. That is strength under the surface.",
  },
  flag: {
    label: "Flag",
    sentence: "A rise has paused in a tight flag, and the price is pressing the top of that range.",
  },
  both: {
    label: "Two signals",
    sentence: "Weekly RSI has made a higher low more than once while price falls, and a tight flag is pressing its top.",
  },
};

/** Sample so Demo Scout can be read with no prices. Not the live tape. */
export const DEMO_CANDLE_SCAN: ScoutCandleScan = {
  coinLab: DEMO_COIN_LAB,
  asOf: "2026-10-06",
  scanned: 8,
  rows: [
    row("TSLA", "turned", 52, 0.112, 0.237, false),
    row("ASML", "stretched", 74, 0.16, 0.04, true),
    row("ADBE", "broken", 38, -0.09, 0.31, false),
    row("MELI", "turned", 58, 0.09, 0.22, false),
    row("AVGO", "turned", 61, 0.07, 0.18, true),
    row("NFLX", "divergence", 32, -0.06, 0.28, false, 0.06, 1),
    row("CRWD", "flag", 58, 0.04, 0.16, true, 0.09, 2),
    row("SHOP", "rebound", 72, 0.14, 0.2, true),
    row("ARM", "stretched", 76, 0.18, 0.03, true),
    row("AXON", "broken", 34, -0.12, 0.28, false),
    row("ULVR.L", "distribution", 62, 0.04, 0.03, true, 0.09),
  ],
};

function row(
  symbol: string,
  kind: ScoutCandleKind,
  weeklyRsi: number,
  eightWeekReturn: number,
  belowHigh3y: number,
  above40w: boolean,
  signalScore?: number,
  signalMask?: 1 | 2 | 3,
): ScoutCandleRow {
  return {
    symbol,
    kind,
    weeklyRsi,
    eightWeekReturn,
    belowHigh3y,
    above40w,
    ...(signalScore != null ? { signalScore } : {}),
    ...(signalMask != null ? { signalMask } : {}),
  };
}

/** A turn that still has room under the high outranks a smaller turn. */
function addScore(row: ScoutCandleRow): number {
  return (row.eightWeekReturn ?? 0) * (row.belowHigh3y ?? 0);
}

/** Hotter, and closer to the high, outranks a milder stretch. */
function waitScore(row: ScoutCandleRow): number {
  return (row.eightWeekReturn ?? 0) * (1 - (row.belowHigh3y ?? 1));
}

function weakScore(row: ScoutCandleRow): number {
  return -(row.eightWeekReturn ?? 0);
}

const TECHNICAL_KINDS = new Set<ScoutCandleKind>([
  "turned",
  "rebound",
  "divergence",
  "flag",
]);

/**
 * Join a constructive technical read onto Scout snapshots: a weekly turn,
 * rebound or flag, or a fresh bullish daily RSI divergence (kind "divergence").
 * The weekly two-swing divergence is left off: the daily one replaces it.
 * Quiet holds, waits, broken trends, and exits are left off so they do not raise the fit.
 */
export function stampWeeklyTechnical<T extends { symbol: string }>(
  items: T[],
  rows: ScoutCandleRow[],
  daily: ScoutDailyDivergence[] = [],
): Array<T & { weeklyTechnical?: { kind: ScoutCandleKind; signalScore: number } }> {
  const bySymbol = new Map<string, { kind: ScoutCandleKind; signalScore: number }>();
  for (const row of daily) {
    if (row.side !== "bullish" || !(row.signalScore > 0)) continue;
    const key = row.symbol.toUpperCase();
    const prev = bySymbol.get(key);
    if (!prev || row.signalScore > prev.signalScore) {
      bySymbol.set(key, { kind: "divergence", signalScore: row.signalScore });
    }
  }
  for (const row of rows) {
    if (!TECHNICAL_KINDS.has(row.kind) || row.kind === "divergence") continue;
    const signalScore = rankScore(row);
    if (!Number.isFinite(signalScore) || signalScore <= 0) continue;
    const key = row.symbol.toUpperCase();
    const prev = bySymbol.get(key);
    if (!prev || signalScore > prev.signalScore) {
      bySymbol.set(key, { kind: row.kind, signalScore });
    }
  }
  if (bySymbol.size === 0) return items;
  return items.map((item) => {
    const read = bySymbol.get(item.symbol.toUpperCase());
    if (!read) return item;
    return { ...item, weeklyTechnical: read };
  });
}

/** Published rank when the column has one. Older columns fall back to the turn product. */
function rankScore(row: ScoutCandleRow): number {
  if (typeof row.signalScore === "number" && Number.isFinite(row.signalScore)) return row.signalScore;
  return addScore(row);
}

function signalCopy(
  row: Pick<ScoutCandleRow, "kind" | "signalMask">,
): { label: string; sentence: string } | null {
  if (row.kind !== "divergence" && row.kind !== "flag") return null;
  if (row.signalMask === 3) return SIGNAL_COPY.both;
  if (row.kind === "divergence") return SIGNAL_COPY.divergence;
  return SIGNAL_COPY.flag;
}

function byScore(a: CandlePick, b: CandlePick): number {
  return b.score - a.score || a.symbol.localeCompare(b.symbol);
}

function pick(
  item: ScoutCandleRow,
  action: CandleAction,
  score: number,
  names: Map<string, string>,
  copy = ACTION_COPY[action],
  evidence?: ScoutCandleEvidence,
): CandlePick {
  const base: CandlePick = {
    ...item,
    name: names.get(item.symbol) ?? item.symbol,
    action,
    label: copy.label,
    sentence: copy.sentence,
    score,
  };
  if (!evidence) return base;
  return { ...base, evidence, ...gateByEvidence(copy, evidence) };
}

/**
 * The published backtest decides how a verdict is worded: backed verdicts
 * keep their label, and a verdict history does not back is shown as
 * something to watch. Both carry the evidence line.
 */
function gateByEvidence(
  copy: { label: string; sentence: string },
  evidence: ScoutCandleEvidence,
): { label: string; sentence: string; unproven?: true } {
  const sentence = `${copy.sentence} ${evidenceLine(evidence)}`;
  if (evidence.open) return { label: copy.label, sentence };
  return { label: `Watch: ${copy.label.toLowerCase()}`, sentence, unproven: true };
}

/**
 * The verdict a held name shows outside Scout (the Crypto page): the same
 * action, wording and "Watch" rule as Scout's list. A plain hold returns null.
 * Without published evidence the verdict shows as it is, as on Scout.
 */
export function heldVerdict(
  row: Pick<ScoutCandleRow, "kind" | "signalMask">,
  evidence: ScoutCandleEvidence | undefined,
): {
  action: Exclude<HeldCandleAction, "hold">;
  label: string;
  sentence: string;
  unproven: boolean;
} | null {
  const action = heldCandleAction(row.kind);
  if (action === "hold") return null;
  const copy = (action === "add" ? signalCopy(row) : null) ?? ACTION_COPY[action];
  if (!evidence) return { action, ...copy, unproven: false };
  const gated = gateByEvidence(copy, evidence);
  return { action, label: gated.label, sentence: gated.sentence, unproven: !!gated.unproven };
}

/**
 * A holding with under 40 weeks of prices: the engine's early read (stance
 * plus caveat). It is untested, so it never carries backtest evidence and is
 * shown in a neutral chip.
 */
function earlyPick(item: ScoutCandleRow, names: Map<string, string>): CandlePick {
  const early = earlyCandleCopy({
    kind: item.kind,
    weeks: item.shortHistoryWeeks ?? 0,
    above40w: item.above40w,
    eightWeekReturn: item.eightWeekReturn,
    belowHigh3y: item.belowHigh3y,
  });
  return {
    ...item,
    name: names.get(item.symbol) ?? item.symbol,
    action: early.action === "add" ? "add" : "wait",
    label: early.label,
    sentence: early.sentence,
    score: 0,
    unproven: true,
  };
}

/**
 * Holdings only when the weekly chart changes the position.
 * Quiet holds stay off the list. New names are the strongest turns, up to 20 in total.
 */
export function buildCandleShortlist(input: {
  scan: ScoutCandleScan | null;
  heldSymbols: string[];
  names: Map<string, string>;
}): CandleShortlist | null {
  if (!input.scan) return null;
  const evidenceOf = (item: ScoutCandleRow) => input.scan?.evidence?.[item.kind];
  const bySymbol = new Map<string, ScoutCandleRow>();
  for (const item of input.scan.rows) bySymbol.set(item.symbol.toUpperCase(), item);
  const held = new Set<string>();
  const earlies: CandlePick[] = [];
  const adds: CandlePick[] = [];
  const waits: CandlePick[] = [];
  const exits: CandlePick[] = [];
  const weaks: CandlePick[] = [];
  for (const symbol of input.heldSymbols) {
    const key = symbol.trim().toUpperCase();
    if (!key || held.has(key)) continue;
    held.add(key);
    const item = bySymbol.get(key);
    if (!item) continue;
    if (item.shortHistoryWeeks) {
      // A recent listing always gets a line: an early read beats no read.
      earlies.push(earlyPick(item, input.names));
      continue;
    }
    const action = heldCandleAction(item.kind);
    const ev = evidenceOf(item);
    if (action === "add") {
      adds.push(pick(item, "add", rankScore(item), input.names, signalCopy(item) ?? undefined, ev));
    } else if (action === "wait") {
      waits.push(pick(item, "wait", waitScore(item), input.names, undefined, ev));
    } else if (action === "exit") {
      exits.push(pick(item, "exit", rankScore(item), input.names, undefined, ev));
    } else if (action === "weak") {
      weaks.push(pick(item, "weak", weakScore(item), input.names, undefined, ev));
    }
  }
  const fresh = input.scan.rows
    .filter(
      (item) =>
        (item.kind === "turned" || item.kind === "divergence" || item.kind === "flag") &&
        !held.has(item.symbol.toUpperCase()),
    )
    .map((item) =>
      pick(item, "new", rankScore(item), input.names, signalCopy(item) ?? undefined, evidenceOf(item)),
    )
    .sort(byScore);
  const rows = [...earlies, ...adds.sort(byScore), ...waits.sort(byScore), ...exits.sort(byScore), ...weaks.sort(byScore), ...fresh].slice(
    0,
    CANDLE_LIST_CAP,
  );
  return { asOf: input.scan.asOf, scanned: input.scan.scanned, rows };
}

export function useScoutCandle(isDemo: boolean): {
  scan: ScoutCandleScan | null;
  loading: boolean;
  /** When the home computer last published (null in Demo or when unknown). */
  publishedAt: string | null;
} {
  const [scan, setScan] = useState<ScoutCandleScan | null>(isDemo ? DEMO_CANDLE_SCAN : null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemo);

  useEffect(() => {
    if (isDemo) {
      setScan(DEMO_CANDLE_SCAN);
      setPublishedAt(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetch(`${apiBase()}/api/scout-candle`, { headers: { Accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error(`candle HTTP ${res.status}`);
        return (await res.json()) as { scan?: ScoutCandleScan | null; publishedAt?: string | null };
      })
      .then((data) => {
        if (cancelled) return;
        setScan(data.scan ?? null);
        setPublishedAt(typeof data.publishedAt === "string" ? data.publishedAt : null);
      })
      .catch(() => {
        if (!cancelled) setScan(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  return { scan, loading, publishedAt };
}
