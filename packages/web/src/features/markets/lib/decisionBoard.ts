/**
 * Gathers the facts for the weekly decision card from what the app already
 * holds (household holdings, daily tape, the published scan and its evidence,
 * the journal reviews, the policy) and runs the engine's buildDecisions.
 */

import { NOT_TESTED, evidenceSentence, verdictOf } from "@/features/markets/lib/evidenceCopy";
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_CONVICTION_RULES,
  buildDecisions,
  evaluateRulesForSymbol,
  ruleIntentLabel,
  tapeStats,
  swingRuleKey,
  swingRuleNow,
  finishedBars,
  dailySignalsNow,
  type DailySignalRead,
  type DecisionBoard,
  type DecisionHolding,
  type DecisionSignal,
  type ReviewItem,
  type SwingEvidenceFacts,
  type SwingRuleNow,
  type TapeStats,
} from "@investment-tracker/engine";
import { buildRetirementBriefView, collectBriefHoldings } from "@/features/markets/lib/scoutBrief";
import { useScoutUniverse } from "@/features/markets/lib/scoutUniverseLive";
import { currentDate, type InvestmentPolicy } from "@investment-tracker/core";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { holdingKey } from "@/features/markets/lib/portfolioTypes";
import { mergeHouseholdLines } from "@/features/markets/lib/householdHoldings";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";
import { loadTapeBatch } from "@/features/markets/lib/tapeStore";
import { heldVerdict, useScoutCandle } from "@/features/markets/lib/scoutCandle";
import type { ScoutCandleScan } from "@/features/markets/lib/scoutCandleTypes";
import {
  journalEntryFor,
  useDecisionLog,
  withShown,
  withStatus,
  type DecisionLogFile,
} from "@/features/markets/lib/decisionLog";
import { loadJournal, saveJournal } from "@/features/markets/lib/journalStore";
import { onBagsChange } from "@/features/sync/bagStore";

/** Household holdings folded into one row per name, keyed by ticker when known. */
function useHouseholdHoldings(): DecisionHolding[] {
  const { openHoldings, marketValueOf, getHoldingOverride } = usePortfolio();
  return useMemo(
    () =>
      mergeHouseholdLines(
        openHoldings.map((h) => {
          const ovr = getHoldingOverride(holdingKey(h.owner, h.account, h.stock));
          const meta = resolveHoldingTickerMeta(h.stock, ovr);
          return {
            symbol: (meta?.ticker ?? ovr?.yahooTicker ?? "").trim().toUpperCase() || null,
            name: h.stock,
            owner: h.owner,
            account: h.account,
            valueGbp: marketValueOf(h.owner, h.account, h.stock) ?? 0,
          };
        }),
      ),
    [openHoldings, marketValueOf, getHoldingOverride],
  );
}

function usePolicy(): InvestmentPolicy {
  const [policy, setPolicy] = useState<InvestmentPolicy>(() => loadMarketPolicy());
  useEffect(() => onBagsChange(["wealth-os-market-policy-v1"], () => setPolicy(loadMarketPolicy())), []);
  return policy;
}

type SwingNowState = {
  now: Record<string, SwingRuleNow>;
  stats: Record<string, TapeStats>;
  /** Daily-candle signals that fired in the last few sessions. */
  daily: Record<string, DailySignalRead[]>;
};

/** Where the swing rule stands for each held ticker, from the daily tape. */
function useSwingNow(
  symbols: string[],
  policy: InvestmentPolicy,
  isDemo: boolean,
): SwingNowState {
  const [now, setNow] = useState<SwingNowState>({ now: {}, stats: {}, daily: {} });
  const key = symbols.slice().sort().join(",");
  const { swingSellRsi, swingBackRsi, swingMaxDays } = policy;
  useEffect(() => {
    let cancelled = false;
    if (!key) {
      setNow({ now: {}, stats: {}, daily: {} });
      return;
    }
    const rule = { sellRsi: swingSellRsi, backRsi: swingBackRsi, maxDays: swingMaxDays };
    void loadTapeBatch(key.split(","), { demo: isDemo }).then((batch) => {
      if (cancelled) return;
      const out: Record<string, SwingRuleNow> = {};
      const stats: Record<string, TapeStats> = {};
      const daily: Record<string, DailySignalRead[]> = {};
      for (const [sym, series] of Object.entries(batch)) {
        if (!series?.bars?.length) continue;
        // Rules read finished sessions only: an intraday RSI can be gone by the close.
        const bars = finishedBars(sym, series.bars);
        out[sym.toUpperCase()] = swingRuleNow(bars, rule);
        const st = tapeStats(bars);
        if (st) stats[sym.toUpperCase()] = st;
        const fresh = dailySignalsNow(bars);
        if (fresh.length > 0) daily[sym.toUpperCase()] = fresh;
      }
      setNow({ now: out, stats, daily });
    });
    return () => {
      cancelled = true;
    };
  }, [key, swingSellRsi, swingBackRsi, swingMaxDays, isDemo]);
  return now;
}

function swingEvidenceFor(scan: ScoutCandleScan | null, symbols: string[], ruleKey: string): Record<string, SwingEvidenceFacts> {
  const rule = scan?.swing?.rules[ruleKey] ?? null;
  const out: Record<string, SwingEvidenceFacts> = {};
  for (const sym of symbols) {
    out[sym] = { rule, name: scan?.swing?.byName[sym]?.[ruleKey] ?? null };
  }
  return out;
}

/**
 * Daily-candle signals on holdings (MACD, crosses, breakouts, formations,
 * candles): an action only when the nightly backtest proves it works after
 * costs; otherwise context with what history shows.
 */
function dailyReadSignals(scan: ScoutCandleScan | null, daily: Record<string, DailySignalRead[]>): DecisionSignal[] {
  const out: DecisionSignal[] = [];
  for (const [sym, reads] of Object.entries(daily)) {
    for (const read of reads) {
      const ev = scan?.dailySignals?.[read.id];
      const history =
        !ev || ev.excess == null
          ? NOT_TESTED
          : evidenceSentence({
              verdict: verdictOf({ open: ev.open, t: ev.t, claim: read.side }),
              vsMarket: ev.excess,
              window: "month",
              cases: ev.n,
              since: ev.from,
            });
      out.push({
        symbol: sym,
        side: read.side === "up" ? "add" : "exit",
        label: `Daily chart: ${read.label}`,
        why: `${read.sentence} ${history}`,
        open: ev?.open === true,
      });
    }
  }
  return out;
}

/** Weekly verdicts on holdings: an action only when their published evidence passed. */
function verdictSignals(scan: ScoutCandleScan | null, symbols: Set<string>): DecisionSignal[] {
  const out: DecisionSignal[] = [];
  for (const row of scan?.rows ?? []) {
    if (!symbols.has(row.symbol) || row.shortHistoryWeeks) continue;
    const evidence = scan?.evidence?.[row.kind];
    const verdict = heldVerdict(row, evidence);
    if (!verdict || verdict.action === "wait") continue;
    out.push({
      symbol: row.symbol,
      side: verdict.action === "add" ? "add" : "exit",
      label: verdict.label.replace(/^Watch: /, ""),
      why: verdict.sentence,
      open: evidence?.open === true,
    });
  }
  return out;
}

/**
 * The retirement brief's label and the built-in RSI rules, as context for the one verdict.
 * A brief "exit" only appears once its gate is open (tested); "wait to rebuy cheaper"
 * and rule hits are untested readings.
 */
function briefAndRuleSignals(args: {
  briefRows: Array<{ symbol: string; action: string; sentence: string }>;
  stats: Record<string, TapeStats>;
  policy: InvestmentPolicy;
}): DecisionSignal[] {
  const out: DecisionSignal[] = [];
  for (const row of args.briefRows) {
    const sym = row.symbol.toUpperCase();
    if (row.action === "exit") out.push({ symbol: sym, side: "exit", label: "Retirement brief: exit", why: row.sentence, open: true });
    else if (row.action === "rebuy")
      out.push({ symbol: sym, side: "exit", label: "Retirement brief: rich, wait to rebuy cheaper", why: row.sentence, open: false });
  }
  for (const [sym, st] of Object.entries(args.stats)) {
    const hits = evaluateRulesForSymbol(DEFAULT_CONVICTION_RULES(sym), st, {
      convictionSymbols: args.policy.convictionSymbols,
      preArmRsiDistance: args.policy.preArmRsiDistance,
    });
    const hit = hits.find((h) => h.intent !== "review");
    if (!hit) continue;
    out.push({
      symbol: sym,
      side: hit.intent === "swing-buy" ? "add" : "exit",
      label: `Your RSI rule: ${ruleIntentLabel(hit.intent).toLowerCase()}`,
      why: hit.why,
      open: false,
    });
  }
  return out;
}

type DecisionBoardState = {
  board: DecisionBoard | null;
  policy: InvestmentPolicy;
  log: DecisionLogFile;
  loading: boolean;
  mark: (key: string, status: "done" | "snoozed" | "dismissed") => void;
  /** Latest close per held ticker, for scoring past suggestions. */
  prices: Record<string, number | null>;
  today: string;
  /** Held ticker → imported company name, so two tickers of one company group together. */
  companyOf: Record<string, string>;
};

export function useDecisionBoard(isDemo: boolean, reviewItems: ReviewItem[]): DecisionBoardState {
  const holdings = useHouseholdHoldings();
  const policy = usePolicy();
  const { scan, loading } = useScoutCandle(isDemo);
  const { log, update } = useDecisionLog(isDemo);
  const symbols = useMemo(() => holdings.map((h) => h.symbol).filter((s): s is string => Boolean(s)), [holdings]);
  const { now: swingNow, stats, daily } = useSwingNow(symbols, policy, isDemo);
  const { brief } = useScoutUniverse(isDemo);
  const { openHoldings, marketValueOf, getHoldingOverride } = usePortfolio();
  const briefRows = useMemo(() => {
    if (!brief) return [];
    return buildRetirementBriefView({
      brief,
      holdings: collectBriefHoldings({ holdings: openHoldings, marketValueOf, getHoldingOverride }),
      incomeTargetPct: policy.incomeTargetPct,
      monthlyDeployGbp: policy.monthlyDeployGbp,
      minHoldDays: policy.minHoldDays,
      asOf: currentDate(),
    }).holdings;
  }, [brief, openHoldings, marketValueOf, getHoldingOverride, policy]);
  const today = currentDate();

  const board = useMemo(() => {
    if (holdings.length === 0) return null;
    const rule = { sellRsi: policy.swingSellRsi, backRsi: policy.swingBackRsi, maxDays: policy.swingMaxDays };
    const names = new Map(holdings.filter((h) => h.symbol).map((h) => [h.symbol!, h.name]));
    return buildDecisions({
      today,
      holdings,
      policy: {
        actionsPerWeek: policy.actionsPerWeek,
        tailPct: policy.tailPct,
        tailPrompt: policy.tailPrompt,
        swingSlicePct: policy.swingSlicePct,
        swing: rule,
      },
      swingNow,
      swingEvidence: swingEvidenceFor(scan, symbols, swingRuleKey(rule)),
      reviews: reviewItems
        .filter((r) => r.kind === "journal-review")
        .map((r) => ({
          id: r.id,
          symbol: r.symbol ?? null,
          name: (r.symbol && names.get(r.symbol.toUpperCase())) || r.symbol || r.title,
          why: r.why,
        })),
      signals: [
        ...verdictSignals(scan, new Set(symbols)),
        ...dailyReadSignals(scan, daily),
        ...briefAndRuleSignals({ briefRows, stats, policy }),
      ],
      openSwings: log.openSwings,
      previousKeys: log.lastKeys,
      hidden: log.hidden,
    });
  }, [holdings, policy, swingNow, stats, daily, briefRows, scan, symbols, reviewItems, log, today]);

  // The forward log: record what the card shows, once per action.
  const actionKey = board?.actions.map((a) => a.key).join("|") ?? "";
  useEffect(() => {
    if (!board) return;
    update((file) => withShown(file, board.actions, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the shown actions
  }, [actionKey, today]);

  const mark = (key: string, status: "done" | "snoozed" | "dismissed") => {
    const action = board?.actions.find((a) => a.key === key);
    if (!action) return;
    update((file) => withStatus(file, action, status, today));
    if (status === "done" && !isDemo) {
      const entry = journalEntryFor(action, new Date().toISOString());
      if (entry) saveJournal([entry, ...loadJournal()]);
    }
  };

  const prices = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [sym, now] of Object.entries(swingNow)) out[sym] = now.lastClose;
    return out;
  }, [swingNow]);

  const companyOf = useMemo(() => {
    const out: Record<string, string> = {};
    for (const h of openHoldings) {
      const ovr = getHoldingOverride(holdingKey(h.owner, h.account, h.stock));
      const sym = (resolveHoldingTickerMeta(h.stock, ovr)?.ticker ?? ovr?.yahooTicker ?? "").trim().toUpperCase();
      if (sym && !out[sym]) out[sym] = h.stock;
    }
    return out;
  }, [openHoldings, getHoldingOverride]);

  return { board, policy, log, loading, mark, prices, today, companyOf };
}
