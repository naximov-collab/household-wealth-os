/**
 * Weekly GBP price history per coin — the volatility behind the Crypto
 * valuation chart. Yahoo weekly candles arrive via the Worker in production
 * (`/api/history`) or the Vite proxy in dev; both shapes are parsed here.
 */

import { cryptoMarketValue, type CryptoPosition } from "@investment-tracker/core";
import {
  normalizeAsset,
  yahooCandidates,
} from "@/features/crypto/lib/cryptoPrices";
import { pickMode, QuoteHttpError } from "@/features/markets/lib/prices";
import { apiBase } from "@/shared/apiBase";

/** One weekly close. `week` is the Monday that starts the week (YYYY-MM-DD). */
export type WeeklyPoint = { week: string; gbp: number };

type CryptoValuePoint = {
  /** Sunday closing the week — or today for the live mark. */
  date: string;
  valueGbp: number;
  today?: boolean;
};

const DAY_MS = 86_400_000;
const HISTORY_RANGE = "5y";
const HISTORY_INTERVAL = "1wk";
const FALLBACK_USD_GBP = 0.75;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isoFromUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Monday (YYYY-MM-DD) of the week holding the given calendar day. */
function mondayForDay(year: number, month0: number, day: number): string {
  const t = Date.UTC(year, month0, day);
  const back = (new Date(t).getUTCDay() + 6) % 7;
  return isoFromUtc(new Date(t - back * DAY_MS));
}

/** Week key for a Yahoo candle: its timestamp read on the exchange's clock. */
export function candleWeek(unixSec: number, gmtoffsetSec: number): string {
  const local = new Date((unixSec + gmtoffsetSec) * 1000);
  return mondayForDay(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
}

/** Week key for a calendar date on the user's device. */
export function weekOf(date: Date): string {
  return mondayForDay(date.getFullYear(), date.getMonth(), date.getDate());
}

export function localIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoFromUtc(new Date(Date.UTC(y, m - 1, d) + days * DAY_MS));
}

/** Candles → one point per week (a duplicate week keeps its later candle), oldest first. */
export function weeklyFromCandles(
  candles: Array<[number, number]>,
  gmtoffsetSec: number,
): WeeklyPoint[] {
  const byWeek = new Map<string, number>();
  for (const [t, close] of candles) {
    if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
    byWeek.set(candleWeek(t, gmtoffsetSec), close);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, gbp]) => ({ week, gbp }));
}

type ParsedHistory = {
  currency: string | null;
  gmtoffset: number;
  candles: Array<[number, number]>;
};

/** Accepts the Worker's compact body or Yahoo's raw chart body. */
export function parseHistoryBody(data: unknown): ParsedHistory | null {
  if (!data || typeof data !== "object") return null;
  const d = data as {
    currency?: string | null;
    gmtoffset?: number;
    points?: unknown;
    chart?: {
      result?: Array<{
        meta?: { currency?: string; gmtoffset?: number };
        timestamp?: Array<number | null>;
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  };
  if (Array.isArray(d.points)) {
    const candles = d.points.filter(
      (p): p is [number, number] =>
        Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number",
    );
    return {
      currency: d.currency ?? null,
      gmtoffset: typeof d.gmtoffset === "number" ? d.gmtoffset : 0,
      candles,
    };
  }
  const result = d.chart?.result?.[0];
  if (!result) return null;
  const stamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const candles: Array<[number, number]> = [];
  for (let i = 0; i < stamps.length; i++) {
    const t = stamps[i];
    const close = closes[i];
    if (t == null || close == null) continue;
    candles.push([t, close]);
  }
  return {
    currency: result.meta?.currency ?? null,
    gmtoffset: result.meta?.gmtoffset ?? 0,
    candles,
  };
}

function historyUrl(symbol: string, mode: "proxy" | "worker" | "direct"): string {
  const sym = encodeURIComponent(symbol);
  if (mode === "worker") {
    return `${apiBase()}/api/history?symbol=${sym}&range=${HISTORY_RANGE}&interval=${HISTORY_INTERVAL}`;
  }
  const path = `/v8/finance/chart/${sym}?range=${HISTORY_RANGE}&interval=${HISTORY_INTERVAL}`;
  return mode === "proxy" ? `/yahoo${path}` : `https://query1.finance.yahoo.com${path}`;
}

async function fetchWeeklyHistory(
  symbol: string,
  mode: "proxy" | "worker" | "direct" = pickMode(),
): Promise<{ currency: string | null; points: WeeklyPoint[] } | null> {
  const res = await fetch(historyUrl(symbol, mode), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new QuoteHttpError(res.status, symbol);
    }
    return null;
  }
  const parsed = parseHistoryBody(await res.json());
  if (!parsed) return null;
  const points = weeklyFromCandles(parsed.candles, parsed.gmtoffset);
  return points.length > 0 ? { currency: parsed.currency, points } : null;
}

/** Latest point at or before `week`; null before the first one. */
export function priceAtOrBefore(points: WeeklyPoint[], week: string): number | null {
  let lo = 0;
  let hi = points.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].week <= week) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best >= 0 ? points[best].gbp : null;
}

/** USD closes → GBP with the USD/GBP close of the same (or nearest earlier) week. */
export function convertUsdPoints(
  usd: WeeklyPoint[],
  fx: WeeklyPoint[],
): WeeklyPoint[] {
  const firstFx = fx[0]?.gbp ?? FALLBACK_USD_GBP;
  return usd.map((p) => ({
    week: p.week,
    gbp: p.gbp * (priceAtOrBefore(fx, p.week) ?? firstFx),
  }));
}

type CryptoHistoryFetch = {
  byAsset: Record<string, { symbol: string; points: WeeklyPoint[] }>;
  missing: string[];
  errors: string[];
};

/**
 * Five years of weekly GBP closes for each asset. GBP pairs are tried first;
 * a USD-only coin is converted week by week with the USD/GBP history.
 */
export async function fetchCryptoWeeklyGbp(
  assets: string[],
): Promise<CryptoHistoryFetch> {
  const mode = pickMode();
  const unique = [...new Set(assets.map(normalizeAsset).filter(Boolean))];
  const byAsset: CryptoHistoryFetch["byAsset"] = {};
  const missing: string[] = [];
  const errors: string[] = [];
  let fxPromise: Promise<WeeklyPoint[]> | null = null;
  const fxHistory = () => {
    fxPromise ??= fetchWeeklyHistory("USDGBP=X", mode)
      .then((h) => h?.points ?? [])
      .catch(() => []);
    return fxPromise;
  };

  await Promise.all(
    unique.map(async (asset) => {
      for (const sym of yahooCandidates(asset)) {
        try {
          const h = await fetchWeeklyHistory(sym, mode);
          if (!h || h.points.length < 2) continue;
          const isUsd =
            sym.endsWith("-USD") || (h.currency ?? "").toUpperCase() === "USD";
          const points = isUsd ? convertUsdPoints(h.points, await fxHistory()) : h.points;
          byAsset[asset] = { symbol: sym, points };
          return;
        } catch (e) {
          errors.push(`${asset}/${sym}: ${e instanceof Error ? e.message : String(e)}`);
          if (e instanceof QuoteHttpError) return;
        }
      }
      missing.push(asset);
    }),
  );
  return { byAsset, missing, errors };
}

/**
 * Today's coins priced at each week's close, plus today's live mark.
 *
 * Quantities are today's — positions carry no purchase date — so the line
 * reads "what this stack was worth", not "what you owned then". Coins with no
 * weekly history contribute their current value flat. The span starts where
 * every tracked coin has a price so a young coin never drops out of the total.
 */
export function buildCryptoValueSeries(args: {
  positions: CryptoPosition[];
  history: Record<string, WeeklyPoint[]>;
  today: Date;
  currentGbp: number;
}): CryptoValuePoint[] {
  const { positions, history, today, currentGbp } = args;
  const thisWeek = weekOf(today);
  const qtyByAsset = new Map<string, number>();
  let flat = 0;
  for (const p of positions) {
    const asset = normalizeAsset(p.asset);
    const hist = history[asset];
    if (p.quantity > 0 && hist && hist.some((pt) => pt.week < thisWeek)) {
      qtyByAsset.set(asset, (qtyByAsset.get(asset) ?? 0) + p.quantity);
    } else {
      flat += cryptoMarketValue(p);
    }
  }
  const tracked = [...qtyByAsset.entries()].map(([asset, qty]) => ({
    qty,
    pts: history[asset]!.filter((pt) => pt.week < thisWeek),
  }));

  const out: CryptoValuePoint[] = [];
  if (tracked.length > 0) {
    const start = tracked
      .map((t) => t.pts[0].week)
      .reduce((a, b) => (a > b ? a : b));
    const weeks = [
      ...new Set(tracked.flatMap((t) => t.pts.map((pt) => pt.week))),
    ]
      .filter((w) => w >= start)
      .sort();
    const cursor = tracked.map(() => 0);
    for (const w of weeks) {
      let value = flat;
      tracked.forEach((t, i) => {
        while (cursor[i] + 1 < t.pts.length && t.pts[cursor[i] + 1].week <= w) {
          cursor[i]++;
        }
        value += t.qty * t.pts[cursor[i]].gbp;
      });
      out.push({ date: addDays(w, 6), valueGbp: Math.round(value * 100) / 100 });
    }
  }
  if (Number.isFinite(currentGbp)) {
    out.push({ date: localIsoDate(today), valueGbp: currentGbp, today: true });
  }
  return out;
}

/**
 * Demo only: a deterministic weekly path ending at the demo mark, with
 * crypto-sized swings (≈7% a week) and a gentle climb, so the demo chart
 * shows what the feature does without touching the network.
 */
export function syntheticWeeklyHistory(
  asset: string,
  endGbp: number,
  weeks: number,
  today: Date,
): WeeklyPoint[] {
  let seed = 2166136261;
  for (const ch of asset) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gauss = () => rand() + rand() + rand() - 1.5;
  const thisWeek = weekOf(today);
  const out: WeeklyPoint[] = [];
  let price = endGbp;
  for (let k = 1; k <= weeks; k++) {
    price /= Math.exp(0.002 + 0.07 * gauss());
    out.push({ week: addDays(thisWeek, -7 * k), gbp: price });
  }
  return out.reverse();
}
