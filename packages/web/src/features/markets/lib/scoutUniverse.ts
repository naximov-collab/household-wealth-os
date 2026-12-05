/**
 * Curated Demo Scout universe — small, deterministic, PAD-safe names.
 * Live loads the index universe from the Worker (`/api/universe`).
 */

import type { ScoutEventItem, ScoutSnapshot } from "@investment-tracker/engine";
import {
  applyEventOverlay,
  filterEventHoldings,
  filterInsiderHoldings,
  filterPeersOfBook,
  filterSmartMoney13fHoldings,
  filterTrustedTrustHoldings,
} from "@investment-tracker/engine";

export const DEMO_SCOUT_UNIVERSE: ScoutSnapshot[] = [
  {
    symbol: "ASML",
    name: "ASML Holding",
    tags: ["semis", "europe"],
    growth: 0.72,
    quality: 0.88,
    drawdownFromHigh: 0.22,
    rsi: 48,
    momentum: 0.55,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["stoxx600"],
    fundValScore: 0.68,
    lastClose: 780,
    eventDaysUntil: 5,
    eventKind: "earnings",
    eventLabel: "Earnings",
  },
  {
    symbol: "NOVO-B.CO",
    name: "Novo Nordisk",
    tags: ["healthcare", "europe"],
    growth: 0.8,
    quality: 0.9,
    drawdownFromHigh: 0.38,
    rsi: 32,
    momentum: 0.35,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["stoxx600"],
  },
  {
    symbol: "ITX.MC",
    name: "Inditex",
    tags: ["consumer", "europe"],
    growth: 0.45,
    quality: 0.78,
    drawdownFromHigh: 0.12,
    rsi: 58,
    momentum: 0.5,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["stoxx600"],
  },
  {
    symbol: "RHM.DE",
    name: "Rheinmetall",
    tags: ["defence", "europe"],
    growth: 0.7,
    quality: 0.62,
    drawdownFromHigh: 0.08,
    rsi: 62,
    momentum: 0.78,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["stoxx600"],
  },
  {
    symbol: "AVGO",
    name: "Broadcom",
    tags: ["semis", "ai"],
    growth: 0.75,
    quality: 0.8,
    drawdownFromHigh: 0.18,
    rsi: 52,
    momentum: 0.7,
    overlapsBookCluster: true,
    fillsCoverageGap: false,
    buyable: true,
    sets: ["sp500", "nasdaq100"],
    fundValScore: 0.74,
  },
  {
    symbol: "ARM",
    name: "Arm Holdings",
    tags: ["semis", "ai"],
    growth: 0.68,
    quality: 0.7,
    drawdownFromHigh: 0.42,
    rsi: 36,
    momentum: 0.4,
    overlapsBookCluster: true,
    fillsCoverageGap: false,
    buyable: true,
    sets: ["nasdaq100"],
    fundValScore: 0.66,
  },
  {
    symbol: "SHOP",
    name: "Shopify",
    tags: ["software", "consumer"],
    growth: 0.65,
    quality: 0.6,
    drawdownFromHigh: 0.28,
    rsi: 44,
    momentum: 0.58,
    overlapsBookCluster: false,
    fillsCoverageGap: false,
    buyable: true,
    fundValScore: 0.63,
  },
  {
    symbol: "MELI",
    name: "MercadoLibre",
    tags: ["consumer", "latam"],
    growth: 0.7,
    quality: 0.68,
    drawdownFromHigh: 0.15,
    rsi: 55,
    momentum: 0.66,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    fundValScore: 0.71,
  },
  {
    symbol: "SPOT",
    name: "Spotify",
    tags: ["software", "consumer"],
    growth: 0.62,
    quality: 0.58,
    drawdownFromHigh: 0.2,
    rsi: 50,
    momentum: 0.6,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["nasdaq100"],
    fundValScore: 0.61,
  },
  {
    symbol: "AXON",
    name: "Axon Enterprise",
    tags: ["defence", "us"],
    growth: 0.66,
    quality: 0.64,
    drawdownFromHigh: 0.14,
    rsi: 54,
    momentum: 0.62,
    overlapsBookCluster: false,
    fillsCoverageGap: true,
    buyable: true,
    sets: ["nasdaq100"],
    fundValScore: 0.65,
  },
  {
    symbol: "IITU.L",
    name: "iShares S&P 500 Info Tech",
    tags: ["etf", "tech"],
    growth: 0.5,
    quality: 0.75,
    drawdownFromHigh: 0.1,
    rsi: 57,
    momentum: 0.6,
    overlapsBookCluster: true,
    fillsCoverageGap: false,
    buyable: true,
  },
  {
    symbol: "3LNG.L",
    name: "Leverage Shares 3x Long Natural Gas",
    tags: ["leverage"],
    growth: 0.2,
    quality: 0.1,
    drawdownFromHigh: 0.55,
    rsi: 40,
    momentum: 0.2,
    overlapsBookCluster: false,
    fillsCoverageGap: false,
    buyable: false,
  },
];

function withoutFrozenEvent(s: ScoutSnapshot): ScoutSnapshot {
  if (s.eventDaysUntil == null && s.eventLabel == null && s.eventKind == null) {
    return s;
  }
  const next: ScoutSnapshot = { ...s };
  delete next.eventDaysUntil;
  delete next.eventKind;
  delete next.eventLabel;
  return next;
}

/**
 * A countdown exists only when a calendar row still has a date ahead.
 * The label is that row’s title. An offset with no date is dropped.
 */
export function applyUpcomingCalendar(
  items: ScoutSnapshot[],
  events: ScoutEventItem[],
): ScoutSnapshot[] {
  const cleared = items.map(withoutFrozenEvent);
  const ahead = events.filter(
    (e) =>
      /^\d{4}-\d{2}-\d{2}$/.test(String(e.date ?? "").slice(0, 10)) &&
      e.daysUntil >= 0,
  );
  return applyEventOverlay(cleared, ahead);
}

export function filterScoutUniverse(
  items: ScoutSnapshot[],
  setId: string,
  opts?: { heldSymbols?: string[] },
): ScoutSnapshot[] {
  if (!setId || setId === "all") return items;
  if (setId === "peers") {
    const peers = filterPeersOfBook(items, opts?.heldSymbols ?? []);
    return peers;
  }
  if (setId === "trust-holdings") {
    return filterTrustedTrustHoldings(items);
  }
  if (setId === "smart-money-13f") {
    return filterSmartMoney13fHoldings(items);
  }
  if (setId === "insider-buys") {
    return filterInsiderHoldings(items);
  }
  if (setId === "event-calendar") {
    return filterEventHoldings(items);
  }
  return items.filter((i) => (i.sets ?? []).includes(setId));
}
