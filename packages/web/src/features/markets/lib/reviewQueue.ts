/**
 * Household queue for Today, plus the watchlist board for Research.
 * Clearance is not queued. The watchlist does not include earnings or deploy.
 */

import { useEffect, useMemo, useState } from "react";
import {
  buildReviewQueue,
  DEFAULT_CONVICTION_RULES,
  evaluateRulesForSymbol,
  type TapeStats,
  evaluateWatchConditions,
  watchConditionLabel,
  ruleIntentLabel,
  type ReviewItem,
} from "@investment-tracker/engine";
import {
  currentDate,
  routeMonthlyDeployment,
  type PersonIsaRoom,
} from "@investment-tracker/core";
import { useScoutUiBag } from "@/features/markets/lib/scoutUiStore";
import { watchInputFromSnap } from "@/features/markets/lib/watchEval";
import {
  buildWatchlistBoard,
  type WatchlistBoardRow,
} from "@/features/markets/lib/watchlistBoard";
import { journalReviewDue } from "@/features/markets/lib/journalMatch";
import { loadJournal } from "@/features/markets/lib/journalStore";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import type { HoldingOverride } from "@/features/markets/lib/holdingOverrides";
import {
  holdingKey,
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";
import type { ScoutSnapshot } from "@investment-tracker/engine";
import {
  dismissalIdSet,
  MARKET_INSIGHTS_KEY,
  useInsightsBag,
  type WatchItem,
} from "@/features/markets/lib/insightsStore";
import { useScoutUniverse } from "@/features/markets/lib/scoutUniverseLive";
import { useScoutTapeEnrich } from "@/features/markets/lib/scoutTapeEnrich";
import { stampWeeklyTechnical, useScoutCandle } from "@/features/markets/lib/scoutCandle";
import {
  daysUntilEvent,
  useMarketEvents,
  type MarketEvent,
} from "@/features/markets/lib/marketEvents";
import { usePortfolio, type OwnerFilter } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useTax } from "@/features/tax/state/TaxContext";
import { isaRoomsFromTax } from "@/features/markets/lib/isaRooms";
import { onBagsChange } from "@/features/sync/bagStore";

function earningsDaysUntil(events: MarketEvent[], symbol: string): number | null {
  const days = events
    .filter(
      (e) =>
        e.kind === "earnings" &&
        e.symbol.toUpperCase() === symbol.toUpperCase(),
    )
    .map((e) => daysUntilEvent(e.date));
  if (days.length === 0) return null;
  return Math.min(...days);
}

export function buildRankedReviewQueue(args: {
  watchlist: WatchItem[];
  scoutUniverse: ScoutSnapshot[];
  openHoldings: TaggedHolding[];
  getHoldingOverride: (key: string) => HoldingOverride | undefined;
  marketValueOf: (owner: string, account: string, stock: string) => number | null;
  totalMarketValue: number | null;
  earningsEvents?: MarketEvent[];
  isaByPerson?: PersonIsaRoom[];
}): ReviewItem[] {
  const {
    watchlist,
    openHoldings,
    getHoldingOverride,
    marketValueOf,
    totalMarketValue,
    earningsEvents = [],
    isaByPerson = [],
  } = args;

  const bookTotal = totalMarketValue ?? 0;
  const policy = loadMarketPolicy();

  const earningsDaysFor = (symbol: string): number | null =>
    earningsDaysUntil(earningsEvents, symbol);

  const evaluated = watchlist.map((w) => {
    const snap = args.scoutUniverse.find(
      (u) => u.symbol.toUpperCase() === w.symbol.toUpperCase(),
    );
    const ev = evaluateWatchConditions(
      watchInputFromSnap(w.symbol, snap, w.conditions ?? [], {
        earningsDaysUntil: earningsDaysFor(w.symbol),
      }),
    );
    return { item: w, ev };
  });
  const readyToLook = evaluated.filter((row) => row.ev.ready && !row.item.exitRef);
  const reentryReady = evaluated.filter((row) => row.ev.ready && row.item.exitRef);

  const deployPlan = (() => {
    const plan = routeMonthlyDeployment(policy, isaByPerson);
    const parts = plan.slices.map(
      (s) =>
        `${s.personId} ${s.wrapper} £${Math.round(s.amountGbp).toLocaleString("en-GB")}`,
    );
    return parts.length > 0
      ? parts.join(" · ")
      : plan.note ||
          "ISA room first when front-load is on; otherwise even through the tax year.";
  })();

  const weightForSymbol = (symbol: string): number => {
    if (!(bookTotal > 0)) return 0.4;
    const mv = openHoldings
      .filter((h) => {
        const meta = resolveHoldingTickerMeta(
          h.stock,
          getHoldingOverride(holdingKey(h.owner, h.account, h.stock)),
        );
        return (meta?.ticker ?? "").toUpperCase() === symbol.toUpperCase();
      })
      .reduce(
        (s, h) => s + (marketValueOf(h.owner, h.account, h.stock) ?? 0),
        0,
      );
    return mv / bookTotal;
  };

  const earnings = earningsEvents
    .filter((e) => e.kind === "earnings")
    .map((e) => ({
      id: `${e.symbol}:${e.date}`,
      symbol: e.symbol,
      date: e.date,
      daysUntil: daysUntilEvent(e.date),
      weight: weightForSymbol(e.symbol) || 0.4,
    }));

  const calendarKinds = new Set([
    "index-inclusion",
    "spin-off",
    "ipo",
    "guidance",
    "ex-dividend",
  ] as const);
  const calendar = earningsEvents
    .filter((e) => (calendarKinds as Set<string>).has(e.kind))
    .map((e) => ({
      id: `${e.kind}:${e.symbol}:${e.date}`,
      symbol: e.symbol,
      kind: e.kind as
        | "index-inclusion"
        | "spin-off"
        | "ipo"
        | "guidance"
        | "ex-dividend",
      date: e.date,
      daysUntil: daysUntilEvent(e.date),
      weight: weightForSymbol(e.symbol) || 0.4,
      title: e.title,
    }));


  const conviction = policy.convictionSymbols ?? [];
  const ruleHits = conviction.flatMap((sym) => {
    const snap = args.scoutUniverse.find(
      (u) => u.symbol.toUpperCase() === sym.toUpperCase(),
    );
    const stats: TapeStats | null =
      snap && snap.rsi != null
        ? {
            lastClose: 0,
            lastDay: "",
            rsi14: snap.rsi,
            range: null,
            trend: {
              ma50: null,
              ma200: null,
              above50: null,
              above200: null,
            },
            change1m: null,
            change3m: null,
            change1y: null,
          }
        : null;
    const hits = evaluateRulesForSymbol(
      DEFAULT_CONVICTION_RULES(sym.toUpperCase()),
      stats,
      {
        convictionSymbols: conviction,
        preArmRsiDistance: policy.preArmRsiDistance,
      },
    );
    return hits.map((h) => ({
      id: h.ruleId,
      symbol: h.symbol,
      intent: h.intent,
      why: h.why,
      weight: weightForSymbol(h.symbol) || 0.45,
    }));
  });

  const asOf = currentDate();
  const journalReviews = loadJournal()
    .map((j) => {
      const due = journalReviewDue(j, asOf);
      if (!due) return null;
      return {
        id: j.id,
        symbol: j.symbol,
        daysOverdue: due.daysOverdue,
        why:
          due.daysOverdue === 0
            ? `${ruleIntentLabel(j.action)} — review the outcome today`
            : `${ruleIntentLabel(j.action)} — review overdue by ${due.daysOverdue} day${due.daysOverdue === 1 ? "" : "s"}`,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  return buildReviewQueue({
    readyToLook: readyToLook.map(({ item, ev }) => ({
      id: item.id,
      symbol: item.symbol,
      why:
        ev.met.map(watchConditionLabel).join(" · ") ||
        "Every watch check you set is now true",
    })),
    reentries: reentryReady.map(({ item, ev }) => ({
      id: item.id,
      symbol: item.symbol,
      why:
        ev.met.map(watchConditionLabel).join(" · ") ||
        item.why ||
        "The buy-back checks you set after the exit are now true",
    })),
    journalReviews,
    earnings,
    calendar,
    ruleHits,
    deploy: {
      monthlyGbp: policy.monthlyDeployGbp,
      planLine: deployPlan,
      hasRoom: policy.monthlyDeployGbp > 0,
    },
  });
}

/** One universe load for Today’s queue and the watchlist board. */
export function useRankedReviewQueue(ownerFilter: OwnerFilter = "ALL"): {
  items: ReviewItem[];
  earningsEvents: MarketEvent[];
  watchlistRows: WatchlistBoardRow[];
  scoutUniverse: ScoutSnapshot[];
  tapeAsOf: string | null;
} {
  const { isDemo } = useAppMode();
  const { inputs: taxInputs } = useTax();
  const { universe: baseUniverse, tapeAsOf } = useScoutUniverse(isDemo);
  const { file: scoutUi } = useScoutUiBag(isDemo);
  const { file: insights } = useInsightsBag(isDemo);
  const {
    openHoldings,
    getHoldingOverride,
    marketValueOf,
    totalMarketValue,
  } = usePortfolio();
  const [rev, setRev] = useState(0);

  useEffect(() => {
    return onBagsChange(
      ["wealth-os-market-policy-v1", MARKET_INSIGHTS_KEY],
      () => setRev((n) => n + 1),
    );
  }, [isDemo]);

  const holdings = useMemo(
    () =>
      openHoldings.filter(isOpenHolding).filter((h) => {
        if (ownerFilter === "ALL") return true;
        return h.owner === ownerFilter;
      }),
    [openHoldings, ownerFilter],
  );

  const heldSymbols = useMemo(() => {
    const out: string[] = [];
    for (const h of holdings) {
      const meta = resolveHoldingTickerMeta(
        h.stock,
        getHoldingOverride(holdingKey(h.owner, h.account, h.stock)),
      );
      const t = meta?.ticker?.trim();
      if (t) out.push(t);
    }
    return out;
  }, [holdings, getHoldingOverride]);

  const prioritySymbols = useMemo(
    () => [...insights.watchlist.map((w) => w.symbol), ...heldSymbols],
    [insights.watchlist, heldSymbols],
  );

  const { universe: taped } = useScoutTapeEnrich(
    baseUniverse,
    prioritySymbols,
    isDemo,
  );
  const { scan } = useScoutCandle(isDemo);
  const universe = useMemo(
    () => stampWeeklyTechnical(taped, scan?.rows ?? [], scan?.daily ?? []),
    [taped, scan],
  );

  const { events: earningsEvents } = useMarketEvents(prioritySymbols, isDemo);

  const items = useMemo(
    () =>
      buildRankedReviewQueue({
        watchlist: insights.watchlist,
        scoutUniverse: universe,
        openHoldings: holdings,
        getHoldingOverride,
        marketValueOf,
        totalMarketValue,
        earningsEvents,
        isaByPerson: isaRoomsFromTax(taxInputs),
      }),
    [
      rev,
      insights.watchlist,
      universe,
      holdings,
      getHoldingOverride,
      marketValueOf,
      totalMarketValue,
      earningsEvents,
      taxInputs,
    ],
  );

  const watchlistRows = useMemo(
    () =>
      buildWatchlistBoard({
        watchlist: insights.watchlist,
        universe,
        lenses: scoutUi.lenses,
        dismissedIds: dismissalIdSet(insights),
        earningsDaysFor: (symbol) => earningsDaysUntil(earningsEvents, symbol),
      }),
    [insights, universe, scoutUi.lenses, earningsEvents],
  );

  return { items, earningsEvents, watchlistRows, scoutUniverse: universe, tapeAsOf };
}
