/**
 * Does the market scanner's list pay, the way Alex would use it?
 *
 * The list: every cached share ranked each session on 12-1 month momentum as a
 * percentile within its own market, pooled; 10 shares held equal-weight, a
 * share joining at rank 10 or better and leaving only below rank 30 (engine
 * marketRank.ts, the same functions the site uses). A decision made at one
 * close is traded at the next close. Costs are Alex's at HL for a £5,000
 * ticket: dealing commission, FX on non-UK shares, UK stamp duty, a spread.
 *
 * What is measured, per calendar quarter:
 * - edge: the list against the average ranked share of the same markets;
 * - excess: the list against each share's own index fund (SPY, ISF.L, EXSA.DE);
 * - net: excess after costs.
 * "Proven" needs a t of 2 or more on the quarterly edge with the earlier and
 * later halves agreeing, a positive edge in the 2024-onwards holdout (never
 * used to choose anything), positive net, and every start offset positive.
 * Quarters do not overlap, so the t is not inflated.
 *
 * The classic chart signals are tested as confirmations inside the ranking:
 * - buy side: among the top 30, do shares with a fresh bullish signal beat the
 *   other top-30 shares over the next 63 sessions?
 * - sell side: among top-half shares, does a bearish signal or an exit rule
 *   (rank falls to the bottom 30%, close under the 200-day average, a 3-ATR
 *   trailing stop) predict trailing the other top-half shares by more than
 *   the cost of selling?
 * A conviction score (0–100) per situation is the share of past cases that
 * went the claimed way, calibrated before 2024 and checked on the holdout.
 *
 * Today's universe leaves out companies that failed or were delisted, which
 * flatters momentum most of all.
 *
 *   node scripts/scout-scanner-backtest.mjs            # all cached names
 *   node scripts/scout-scanner-backtest.mjs --limit=200 --ticket=5000
 *
 * Writes data/local-persist/scout-scanner-evidence.json. Nothing is published.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import {
  barIndexOnOrBefore,
  benchmarkFor,
  cohortStats,
  evidenceSummary,
  hlTradeCost,
} from "./lib/backtest-stats.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const outPath = join(persistDir, "scout-scanner-evidence.json");
/** Today's ranking and traits for the site (published by scout-candle.mjs). */
const todayPath = join(persistDir, "scout-scanner-today.json");
const engineDist = join(root, "packages", "engine", "dist");

const BENCHMARKS = ["SPY", "ISF.L", "EXSA.DE"];
/** Forward window for confirmations, exits and conviction: a quarter. */
const HORIZON = 63;
/** A signal counts as fresh for this many sessions after it fires. */
const FRESH = 3;
/** A name's bar this many calendar days before a session is stale. */
const STALE_DAYS = 5;
/** Quarters from this date on are the holdout. */
export const HOLDOUT_FROM = "2024-01-01";
/** Variants this script tries; any single pass among them may be chance. */
const VARIANTS_NOTE = "1 list rule (buffered top 10, daily) with a quarterly top-10 reference; 3 start offsets; 37 confirmations; 3 exits.";

const isEntry = Boolean(
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function daysBetween(a, b) {
  return (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
}

/** Quarter label for a day, with quarters starting `offset` months after Jan. */
export function quarterKey(day, offset = 0) {
  const m = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 - offset;
  const year = Math.floor(m / 12);
  return `${year}-Q${Math.floor((m - year * 12) / 3) + 1}${offset ? `+${offset}` : ""}`;
}

/**
 * Mean, t, earlier and later halves and win count of a series of
 * non-overlapping quarterly values.
 * @param {number[]} xs
 */
export function seriesStats(xs) {
  const n = xs.length;
  const mean = n > 0 ? xs.reduce((a, b) => a + b, 0) / n : null;
  const sd =
    n > 1 && mean != null ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  const half = Math.floor(n / 2);
  const avg = (ys) => (ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : null);
  return {
    n,
    mean,
    t: mean != null && sd != null && sd > 0 ? mean / (sd / Math.sqrt(n)) : null,
    early: avg(xs.slice(0, half)),
    late: avg(xs.slice(half)),
    wins: xs.filter((x) => x > 0).length,
  };
}

/**
 * Replays the list day by day. Decisions at close t are traded at close t+1.
 * @param {object} u universe (see loadUniverse)
 * @param {object} engine compiled engine/marketRank
 * An exit rule is `blocked(symbol, t)`: true when the share must not be held
 * after close t. A blocked member is sold, and a share sold by the rule waits
 * `cooldown` sessions (and until the rule clears) before it can rejoin.
 * Days with no members earn nothing (cash) and are still counted.
 * @param {{ mode: "buffered" | "quarterly", offset: number, ticket: number, blocked?: (symbol: string, t: number) => boolean, cooldown?: number }} opts
 */
export function simulateList(u, engine, opts) {
  const { T, days, names, benchRet, marketMean } = u;
  const size = engine.SCANNER_RULES.size;
  const cooldown = opts.cooldown ?? 10;
  /** @type {Map<string, number>} */
  const exitedAt = new Map();
  const isBlocked = (sym, t) => {
    if (!opts.blocked) return false;
    const at = exitedAt.get(sym);
    return (at != null && t - at < cooldown) || opts.blocked(sym, t);
  };
  const markets = Object.keys(benchRet);
  /** Daily net return and the index's, for drawdown and risk. */
  const daily = { net: /** @type {number[]} */ ([]), ix: /** @type {number[]} */ ([]) };
  /** @type {string[]} */
  let members = [];
  /** @type {{ members: string[], joined: string[], left: string[] } | null} */
  let queued = null;
  /** @type {Map<string, { port: number, avg: number, ix: number, net: number, days: number }>} */
  const quarters = new Map();
  let lastQuarter = null;
  let trades = 0;
  for (let t = u.firstRanked + 1; t < T; t++) {
    const q = quarterKey(days[t], opts.offset);
    // 1. Returns earned today by yesterday's members.
    let rp = 0;
    let ravg = 0;
    let rix = 0;
    if (members.length > 0) {
      for (const sym of members) {
        const nm = names.get(sym);
        const r = nm.ret[t];
        rp += Number.isFinite(r) ? r : 0;
        const mm = marketMean[nm.market]?.[t];
        ravg += Number.isFinite(mm) ? mm : 0;
        const br = benchRet[nm.market]?.[t];
        rix += Number.isFinite(br) ? br : 0;
      }
      rp /= members.length;
      ravg /= members.length;
      rix /= members.length;
    } else {
      // In cash: measured against the markets the list ranks.
      const mean = (rec) => {
        const xs = markets.map((m) => rec[m]?.[t]).filter((x) => Number.isFinite(x));
        return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
      };
      ravg = mean(marketMean);
      rix = mean(benchRet);
    }
    // 2. Execute yesterday's decision at today's close; charge its costs today.
    let cost = 0;
    if (queued) {
      for (const sym of queued.joined) cost += hlTradeCost(sym, "buy", opts.ticket) / size;
      for (const sym of queued.left) cost += hlTradeCost(sym, "sell", opts.ticket) / size;
      trades += queued.joined.length + queued.left.length;
      members = queued.members;
      queued = null;
    }
    daily.net.push((1 + rp) * (1 - cost) - 1);
    daily.ix.push(rix);
    {
      const acc = quarters.get(q) ?? { port: 1, avg: 1, ix: 1, net: 1, days: 0 };
      acc.port *= 1 + rp;
      acc.avg *= 1 + ravg;
      acc.ix *= 1 + rix;
      acc.net *= (1 + rp) * (1 - cost);
      acc.days += 1;
      quarters.set(q, acc);
    }
    // 3. Today's decision from today's ranking.
    const ranked = u.rankedOn(t);
    if (ranked.length === 0) continue;
    if (opts.mode === "buffered") {
      /** @type {Set<string>} */
      const out = new Set();
      if (opts.blocked) {
        for (const sym of members) if (isBlocked(sym, t)) out.add(sym);
        for (const r of ranked) {
          if (r.rank > engine.SCANNER_RULES.keepWithin) break;
          if (isBlocked(r.symbol, t)) out.add(r.symbol);
        }
      }
      const step = engine.stepList(members, ranked, engine.SCANNER_RULES, out);
      if (opts.blocked) for (const sym of step.left) if (out.has(sym)) exitedAt.set(sym, t);
      if (step.joined.length > 0 || step.left.length > 0) queued = step;
    } else if (q !== lastQuarter) {
      const top = ranked.slice(0, size).map((r) => r.symbol);
      const joined = top.filter((s) => !members.includes(s));
      const left = members.filter((s) => !top.includes(s));
      if (joined.length > 0 || left.length > 0) queued = { members: top, joined, left };
    }
    lastQuarter = q;
  }
  // Whole quarters only: the first and last may be partial.
  const keys = [...quarters.keys()];
  const full = keys.slice(1, -1).map((k) => ({ quarter: k, ...quarters.get(k) }));
  return { quarters: full, trades, daily };
}

/**
 * Growth, worst fall and return per unit of risk from daily returns.
 * @param {number[]} rets
 */
export function riskStats(rets) {
  let level = 1;
  let peak = 1;
  let maxDd = 0;
  for (const r of rets) {
    level *= 1 + r;
    peak = Math.max(peak, level);
    maxDd = Math.min(maxDd, level / peak - 1);
  }
  const n = rets.length;
  const mean = n ? rets.reduce((a, b) => a + b, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  return {
    cagr: n ? level ** (252 / n) - 1 : null,
    maxDrawdown: maxDd,
    sharpe: sd > 0 ? (mean / sd) * Math.sqrt(252) : null,
  };
}

/** Summary of one simulation, with the holdout split. */
export function listEvidence(sim, holdoutFrom = HOLDOUT_FROM) {
  const q = sim.quarters;
  const edge = q.map((x) => x.port - x.avg);
  const excess = q.map((x) => x.port - x.ix);
  const net = q.map((x) => x.net - x.ix);
  const holdoutStart = Number(holdoutFrom.slice(0, 4));
  const isHoldout = (k) => Number(k.slice(0, 4)) >= holdoutStart;
  const hold = q.filter((x) => isHoldout(x.quarter));
  const e = seriesStats(edge);
  const n = seriesStats(net);
  const h = seriesStats(hold.map((x) => x.port - x.avg));
  const hn = seriesStats(hold.map((x) => x.net - x.ix));
  // Robust to a few runaway quarters: the median, and the mean without the best three.
  const sorted = [...edge].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] * 0.5 + sorted[Math.ceil((sorted.length - 1) / 2)] * 0.5 : null;
  const withoutBest = seriesStats(sorted.slice(0, Math.max(0, sorted.length - 3)));
  return {
    medianEdge: median,
    edgeWithoutBest3: withoutBest.mean,
    tWithoutBest3: withoutBest.t,
    edgeWins: e.wins,
    quarters: q.length,
    from: q[0]?.quarter ?? null,
    edge: e.mean,
    t: e.t,
    early: e.early,
    late: e.late,
    excess: seriesStats(excess).mean,
    net: n.mean,
    netWins: n.wins,
    worstNet: net.length ? Math.min(...net) : null,
    holdoutQuarters: hold.length,
    holdoutEdge: h.mean,
    holdoutNet: hn.mean,
    tradesPerQuarter: q.length ? sim.trades / (q.length + 2) : null,
  };
}

/** The list's gate. */
export function listProven(ev) {
  return (
    ev.medianEdge != null &&
    ev.medianEdge > 0 &&
    ev.edgeWithoutBest3 != null &&
    ev.edgeWithoutBest3 > 0 &&
    ev.t != null &&
    ev.t >= 2 &&
    ev.early > 0 &&
    ev.late > 0 &&
    ev.holdoutEdge != null &&
    ev.holdoutEdge > 0 &&
    ev.net != null &&
    ev.net > 0
  );
}

/**
 * Event evidence for a confirmation or an exit: the usual cross-quarter gate,
 * plus the holdout's mean pointing the same way and, for a sell, saving more
 * than the cost of selling.
 * @param {Array<{ cohort: string, x: number, cost: number, day: string }>} samples
 * @param {"above" | "below"} direction
 */
export function eventEvidence(samples, direction, holdoutFrom = HOLDOUT_FROM) {
  const ev = evidenceSummary(cohortStats(samples), direction);
  const hold = samples.filter((s) => s.day >= holdoutFrom);
  const holdMean = hold.length ? hold.reduce((a, s) => a + s.x, 0) / hold.length : null;
  const sellCost = samples.length ? samples.reduce((a, s) => a + s.cost, 0) / samples.length : 0;
  const sign = direction === "above" ? 1 : -1;
  const holdsUp = holdMean != null && sign * holdMean > 0;
  const paysCost = direction === "above" || (ev.mean != null && -ev.mean > sellCost);
  return { ...ev, holdout: holdMean, holdoutN: hold.length, open: ev.open && holdsUp && paysCost };
}

/**
 * Loads every cached share onto SPY's session calendar.
 * @param {object} engine
 * @param {object} signals compiled engine/dailySignals
 * @param {object} divergence compiled engine/dailyDivergence
 * @param {number} limit
 */
export function loadUniverse(engine, signals, divergence, limit, opts = { sizeFilter: true }) {
  const spy = readJson(join(barsDir, "SPY.json"));
  if (!spy?.bars?.length) throw new Error("SPY bars missing from the brief cache");
  const days = spy.bars.map((b) => b[0]);
  const T = days.length;
  const files = existsSync(barsDir) ? readdirSync(barsDir).filter((n) => n.endsWith(".json") && n !== "tickers.json") : [];
  const picked = limit > 0 ? files.filter((_, i) => i % Math.max(1, Math.floor(files.length / limit)) === 0).slice(0, limit) : files;

  /** Maps a series onto the calendar: bar index per session, -1 when stale or missing. */
  const mapOnto = (bars) => {
    const idx = new Int32Array(T).fill(-1);
    let j = -1;
    for (let t = 0; t < T; t++) {
      while (j + 1 < bars.length && bars[j + 1][0] <= days[t]) j += 1;
      if (j >= 0 && daysBetween(bars[j][0], days[t]) <= STALE_DAYS) idx[t] = j;
    }
    return idx;
  };
  /** Daily return per session from a total-return index. */
  const dailyReturns = (index, idx) => {
    const ret = new Float64Array(T).fill(Number.NaN);
    for (let t = 1; t < T; t++) {
      const a = idx[t - 1];
      const b = idx[t];
      if (a < 0 || b < 0) continue;
      ret[t] = b === a ? 0 : index.tr[b] / index.tr[a] - 1;
    }
    return ret;
  };

  /** @type {Record<string, Float64Array>} */
  const benchRet = {};
  /** @type {Record<string, { index: any, idx: Int32Array }>} */
  const benchSeries = {};
  for (const code of BENCHMARKS) {
    const doc = readJson(join(barsDir, `${code.replace(/[^A-Z0-9._-]/gi, "_")}.json`));
    if (!doc?.bars?.length) continue;
    const index = engine.totalReturnIndex(doc.bars, doc.dividends ?? []);
    const idx = mapOnto(doc.bars);
    benchRet[code] = dailyReturns(index, idx);
    benchSeries[code] = { index, idx };
  }

  /** @type {Map<string, any>} */
  const names = new Map();
  for (const file of picked) {
    const doc = readJson(join(barsDir, file));
    if (!doc?.bars?.length || doc.extra === true) continue;
    const symbol = String(doc.symbol ?? file.replace(/\.json$/i, "")).toUpperCase();
    if (BENCHMARKS.includes(symbol)) continue;
    const market = benchmarkFor(symbol);
    if (!benchRet[market]) continue;
    const index = engine.totalReturnIndex(doc.bars, doc.dividends ?? []);
    const idx = mapOnto(doc.bars);
    // Ranked only while tradable: price of at least 1 and 1 million traded a day.
    const pence = symbol.endsWith(".L");
    const mom = new Float64Array(T).fill(Number.NaN);
    const value = new Float64Array(T).fill(Number.NaN);
    for (let t = 0; t < T; t++) {
      if (idx[t] < 0) continue;
      const m = engine.momentum121At(index, idx[t]);
      if (m == null || !engine.tradableAt(doc.bars, idx[t], { pence })) continue;
      mom[t] = m;
      const v = engine.averageTradedValue(doc.bars, idx[t], { pence });
      if (v != null) value[t] = v;
    }
    // Bar index -> session, for placing each signal on the calendar.
    const sessionOf = new Map();
    for (let t = 0; t < T; t++) if (idx[t] >= 0 && !sessionOf.has(idx[t])) sessionOf.set(idx[t], t);
    const filled = engine.filledBars(doc.bars);
    /** @type {Array<{ t: number, id: string, side: "up" | "down" }>} */
    const fires = [];
    for (const f of signals.dailySignalFires(filled)) {
      const t = sessionOf.get(f.index);
      if (t != null) fires.push({ t, id: f.id, side: signals.DAILY_SIGNALS[f.id].side });
    }
    for (const side of ["bullish", "bearish"]) {
      for (const f of divergence.rsiDivergenceFires(filled, side)) {
        const t = sessionOf.get(f.index);
        if (t != null) fires.push({ t, id: side === "bullish" ? "rsi-div-up" : "rsi-div-down", side: side === "bullish" ? "up" : "down" });
      }
    }
    // Trend and stop state per session: close, 200-day average, 3-ATR stop under the 63-session high.
    const closes = filled.map((b) => b[4]);
    const sma200 = engine.smaSeries(closes, 200);
    const atr = engine.atrSeries(filled);
    const trendBreak = new Uint8Array(T);
    const stopHit = new Uint8Array(T);
    for (let t = 1; t < T; t++) {
      const i = idx[t];
      const p = idx[t - 1];
      if (i < 0 || p < 0 || i === p) continue;
      if (sma200[i] != null && sma200[p] != null && closes[p] >= sma200[p] && closes[i] < sma200[i]) trendBreak[t] = 1;
      if (atr[i] != null && i >= 63) {
        let hi = 0;
        for (let k = i - 63; k < i; k++) hi = Math.max(hi, closes[k]);
        const stop = hi - 3 * atr[i];
        const prevStop = atr[p] != null ? hi - 3 * atr[p] : stop;
        if (closes[p] >= prevStop && closes[i] < stop) stopHit[t] = 1;
      }
    }
    names.set(symbol, {
      symbol,
      market,
      index,
      idx,
      ret: dailyReturns(index, idx),
      mom,
      value,
      fires,
      trendBreak,
      stopHit,
    });
  }

  // Rank every session once; keep pooled percentile per name per session.
  const list = [...names.values()];
  const pct = new Map(list.map((n) => [n.symbol, new Float32Array(T).fill(Number.NaN)]));
  const rank = new Map(list.map((n) => [n.symbol, new Int32Array(T)]));
  const poolSize = new Int32Array(T);
  /** @type {Array<any[]>} */
  const rankedCache = new Array(T);
  let firstRanked = -1;
  for (let t = 0; t < T; t++) {
    const rows = [];
    for (const n of list) {
      if (Number.isFinite(n.mom[t])) {
        rows.push({ symbol: n.symbol, market: n.market, mom: n.mom[t], value: Number.isFinite(n.value[t]) ? n.value[t] : null });
      }
    }
    // Only shares that were large on the day, so today's index members that were small then do not count early.
    const ranked = engine.rankPool(opts.sizeFilter ? engine.largeAtTheTime(rows) : rows);
    rankedCache[t] = ranked;
    poolSize[t] = ranked.length;
    if (ranked.length > 0 && firstRanked < 0) firstRanked = t;
    for (const r of ranked) {
      pct.get(r.symbol)[t] = 1 - engine.poolPercentile(r.rank, ranked.length);
      rank.get(r.symbol)[t] = r.rank;
    }
  }
  // The average ranked share per market and session (ranked the session before).
  /** @type {Record<string, Float64Array>} */
  const marketMean = {};
  for (const code of BENCHMARKS) {
    const sum = new Float64Array(T);
    const cnt = new Int32Array(T);
    for (const n of list) {
      if (n.market !== code) continue;
      const p = pct.get(n.symbol);
      for (let t = 1; t < T; t++) {
        if (Number.isFinite(p[t - 1]) && Number.isFinite(n.ret[t])) {
          sum[t] += n.ret[t];
          cnt[t] += 1;
        }
      }
    }
    marketMean[code] = Float64Array.from(sum, (s, t) => (cnt[t] > 0 ? s / cnt[t] : Number.NaN));
  }

  /**
   * Total return of a name over `h` sessions from t, or null. Capped at -90%
   * and +100% (the cap the evidence tests use), here so a share and its peers
   * are capped alike and one runaway share cannot drag every comparison.
   */
  const fwd = (sym, t, h = HORIZON) => {
    const n = names.get(sym);
    if (!n || t + h >= T) return null;
    const a = n.idx[t];
    const b = n.idx[t + h];
    if (a < 0 || b < 0 || b <= a) return null;
    if (n.index.badUpTo[b] - n.index.badUpTo[a] > 0) return null;
    return Math.max(-0.9, Math.min(1, n.index.tr[b] / n.index.tr[a] - 1));
  };
  const benchFwd = (code, t, h = HORIZON) => {
    const s = benchSeries[code];
    if (!s || t + h >= T) return null;
    const a = s.idx[t];
    const b = s.idx[t + h];
    return a < 0 || b < 0 || b <= a ? null : s.index.tr[b] / s.index.tr[a] - 1;
  };

  return {
    T,
    days,
    names,
    pct,
    rank,
    poolSize,
    benchRet,
    marketMean,
    firstRanked: Math.max(0, firstRanked),
    rankedOn: (t) => rankedCache[t] ?? [],
    fwd,
    benchFwd,
  };
}

/**
 * Confirmation, exit and conviction samples.
 * @param {ReturnType<typeof loadUniverse>} u
 * @param {object} engine
 * @param {number} ticket
 */
function eventSamples(u, engine, ticket) {
  const { T, days, names, pct, rank, poolSize, fwd, benchFwd } = u;
  const topN = engine.SCANNER_RULES.keepWithin;
  /** Mean forward return of a peer group per session, cached. */
  const peerCache = new Map();
  const peerMean = (t, kind) => {
    const key = `${kind}:${t}`;
    if (peerCache.has(key)) return peerCache.get(key);
    let sum = 0;
    let cnt = 0;
    for (const r of u.rankedOn(t)) {
      if (kind === "top30" ? r.rank > topN : pct.get(r.symbol)[t] < 0.5) continue;
      const f = fwd(r.symbol, t);
      if (f != null) {
        sum += f;
        cnt += 1;
      }
    }
    const m = cnt > 0 ? sum / cnt : null;
    peerCache.set(key, m);
    return m;
  };
  /** @type {Map<string, Array<{ cohort: string, x: number, cost: number, day: string }>>} */
  const confirm = new Map();
  /** @type {Record<string, Array<{ cohort: string, x: number, cost: number, day: string }>>} */
  const exits = { rank: [], trend: [], stop: [] };
  /** Sell-side situations for conviction: exit kind x rank band, hit = trailed the index by more than the sale cost. */
  /** @type {Array<{ kind: string, band: string, day: string, hit: boolean }>} */
  const sellCases = [];
  const quarter = (t) => quarterKey(days[t]);
  for (const n of names.values()) {
    const p = pct.get(n.symbol);
    const sellCost = hlTradeCost(n.symbol, "sell", ticket);
    const record = (list, t, x) => list.push({ cohort: quarter(t), x, cost: sellCost, day: days[t] });
    const sellCase = (kind, t) => {
      const f = fwd(n.symbol, t);
      const b = benchFwd(n.market, t);
      if (f == null || b == null) return;
      sellCases.push({ kind, band: engine.rankBand(rank.get(n.symbol)[t] || poolSize[t], poolSize[t]), day: days[t], hit: f - b < -sellCost });
    };
    for (const fire of n.fires) {
      const t = fire.t;
      const f = fwd(n.symbol, t);
      if (f == null) continue;
      if (fire.side === "up") {
        if (!(rank.get(n.symbol)[t] > 0 && rank.get(n.symbol)[t] <= topN)) continue;
        const m = peerMean(t, "top30");
        if (m == null) continue;
        const list = confirm.get(`buy:${fire.id}`) ?? [];
        list.push({ cohort: quarter(t), x: f - m, cost: 0, day: days[t] });
        confirm.set(`buy:${fire.id}`, list);
      } else {
        if (!(p[t] >= 0.5)) continue;
        const m = peerMean(t, "half");
        if (m == null) continue;
        const list = confirm.get(`sell:${fire.id}`) ?? [];
        record(list, t, f - m);
        confirm.set(`sell:${fire.id}`, list);
      }
    }
    // Exits, each at most once a quarter per name, on shares in the top half a quarter earlier.
    const last = { rank: -HORIZON, trend: -HORIZON, stop: -HORIZON };
    for (let t = HORIZON; t < T; t++) {
      if (!(p[t - HORIZON] >= 0.5)) continue;
      const fire = {
        rank: Number.isFinite(p[t]) && p[t] < 0.3 && Number.isFinite(p[t - 1]) && p[t - 1] >= 0.3,
        trend: n.trendBreak[t] === 1,
        stop: n.stopHit[t] === 1,
      };
      for (const kind of /** @type {const} */ (["rank", "trend", "stop"])) {
        if (!fire[kind] || t - last[kind] < HORIZON) continue;
        const f = fwd(n.symbol, t);
        const m = peerMean(t, "half");
        if (f == null || m == null) continue;
        last[kind] = t;
        record(exits[kind], t, f - m);
        sellCase(kind, t);
      }
    }
  }
  return { confirm, exits, sellCases };
}

/**
 * Buy-side conviction samples: every 21 sessions, each share in the top 30%
 * of the pool, its rank band and its fresh proven confirmations; hit = beat
 * its index over the next quarter after a round trip.
 */
/**
 * A share's traits on a session, from its total-return index: the last
 * quarter's return, annualised volatility over the last quarter, and how far
 * it sits below its 52-week high. Null without a clean year behind it.
 */
export function shareTraits(n, t) {
  const i = n.idx[t];
  if (i < 252) return null;
  const tr = n.index.tr;
  if (n.index.badUpTo[i] - n.index.badUpTo[i - 252] > 0) return null;
  let s = 0;
  let s2 = 0;
  for (let j = i - 62; j <= i; j++) {
    const x = Math.log(tr[j] / tr[j - 1]);
    s += x;
    s2 += x * x;
  }
  const mean = s / 63;
  let high = 0;
  for (let j = i - 251; j <= i; j++) high = Math.max(high, tr[j]);
  return {
    r3: tr[i] / tr[i - 63] - 1,
    vol: Math.sqrt(Math.max(0, s2 / 63 - mean * mean)) * Math.sqrt(252),
    offHigh: high > 0 ? 1 - tr[i] / high : 0,
  };
}

/** A share's situation: rank band, volatility third, and at its high (<10% off), on a dip (10–25%) or deep (25%+). */
export function situationKey(band, vol, offHigh, volCuts) {
  const tier = vol < volCuts[0] ? 0 : vol < volCuts[1] ? 1 : 2;
  return `${band}/v${tier}/${offHigh >= 0.25 ? "deep" : offHigh >= 0.1 ? "dip" : "high"}`;
}

/** Shrink a situation's average towards the overall one, worth this many cases. */
const SHRINK_CASES = 50;

/**
 * Conviction for buy candidates, by expected gain. Every 21 sessions, each
 * share in the top 30% of the pool is a case: its situation and what it did
 * against its own market over the next quarter, after a round trip. A
 * situation's expected gain is its average (pulled towards the overall
 * average by how few cases it has), measured before 2024. Conviction 0–100 is
 * where that expected gain sits among all those cases: 86 means its
 * situation did better than 86% of past top-ranked cases. The 2024+ cases
 * check that the ordering held.
 */
export function buyConviction(u, engine, ticket, holdoutFrom = HOLDOUT_FROM) {
  const { T, days, names, rank, poolSize, fwd, benchFwd } = u;
  /** @type {Array<{ band: string, vol: number, offHigh: number, day: string, x: number }>} */
  const cases = [];
  for (let t = u.firstRanked; t + HORIZON < T; t += 21) {
    const size = poolSize[t];
    if (size === 0) continue;
    for (const n of names.values()) {
      const r = rank.get(n.symbol)[t];
      if (!(r > 0) || r / size > 0.3) continue;
      const traits = shareTraits(n, t);
      const f = fwd(n.symbol, t);
      const b = benchFwd(n.market, t);
      if (!traits || f == null || b == null) continue;
      const cost = hlTradeCost(n.symbol, "buy", ticket) + hlTradeCost(n.symbol, "sell", ticket);
      cases.push({ band: engine.rankBand(r, size), vol: traits.vol, offHigh: traits.offHigh, day: days[t], x: f - b - cost });
    }
  }
  const dev = cases.filter((c) => c.day < holdoutFrom);
  const vols = dev.map((c) => c.vol).sort((a, b) => a - b);
  const volCuts = [vols[Math.floor(vols.length / 3)] ?? 0, vols[Math.floor((2 * vols.length) / 3)] ?? 0];
  const overall = dev.length ? dev.reduce((a, c) => a + c.x, 0) / dev.length : 0;
  /** @type {Record<string, { cases: number, sum: number, big: number, loss: number, holdoutCases: number, holdoutSum: number }>} */
  const acc = {};
  for (const c of cases) {
    const key = situationKey(c.band, c.vol, c.offHigh, volCuts);
    const row = (acc[key] ??= { cases: 0, sum: 0, big: 0, loss: 0, crash: 0, holdoutCases: 0, holdoutSum: 0 });
    if (c.day < holdoutFrom) {
      row.cases += 1;
      row.sum += c.x;
      if (c.x >= 0.3) row.big += 1;
      if (c.x < 0) row.loss += 1;
      if (c.x <= -0.3) row.crash += 1;
    } else {
      row.holdoutCases += 1;
      row.holdoutSum += c.x;
    }
  }
  const expected = (row) => (row.sum + SHRINK_CASES * overall) / (row.cases + SHRINK_CASES);
  // Conviction: share of development cases whose situation expects less.
  const devExpected = dev.map((c) => expected(acc[situationKey(c.band, c.vol, c.offHigh, volCuts)])).sort((a, b) => a - b);
  const percentile = (v) => {
    let lo = 0;
    let hi = devExpected.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (devExpected[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return devExpected.length ? Math.round((lo / devExpected.length) * 100) : 50;
  };
  /** @type {Record<string, any>} */
  const table = {};
  for (const [key, row] of Object.entries(acc)) {
    const e = expected(row);
    table[key] = {
      score: percentile(e),
      expected: e,
      cases: row.cases,
      bigWin: row.cases ? row.big / row.cases : null,
      loss: row.cases ? row.loss / row.cases : null,
      /** Share that trailed the market by 30% or more: the downside of the same situation. */
      crash: row.cases ? row.crash / row.cases : null,
      holdoutCases: row.holdoutCases,
      holdoutMean: row.holdoutCases ? row.holdoutSum / row.holdoutCases : null,
    };
  }
  // Did the ordering hold after 2024? Rank correlation over situations with enough holdout cases.
  const both = Object.values(table).filter((r) => r.holdoutCases >= 20);
  const rankOf = (xs) => {
    const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    const out = new Array(xs.length);
    order.forEach(([, i], k) => (out[i] = k));
    return out;
  };
  let holdoutCorrelation = null;
  if (both.length >= 4) {
    const a = rankOf(both.map((r) => r.expected));
    const b = rankOf(both.map((r) => r.holdoutMean));
    const n = both.length;
    const d2 = a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0);
    holdoutCorrelation = 1 - (6 * d2) / (n * (n * n - 1));
  }
  return { volCuts, overall, table, holdoutCorrelation, situations: Object.keys(table).length, cases: cases.length };
}

/**
 * Today's ranking for the site: every ranked share's rank and traits on the
 * latest session, with its conviction situation.
 */
export function todaySnapshot(u, engine, conviction) {
  const t = u.T - 1;
  const ranked = u.rankedOn(t);
  const rows = [];
  for (const r of ranked) {
    const n = u.names.get(r.symbol);
    const traits = n ? shareTraits(n, t) : null;
    if (!traits) continue;
    rows.push({
      symbol: r.symbol,
      rank: r.rank,
      mom: r.mom,
      r3: traits.r3,
      vol: traits.vol,
      offHigh: traits.offHigh,
      situation: r.rank / ranked.length <= 0.3 ? situationKey(engine.rankBand(r.rank, ranked.length), traits.vol, traits.offHigh, conviction.volCuts) : null,
    });
  }
  return { asOf: u.days[t], pool: ranked.length, rows };
}

/** Hit counts per situation key, split into development and holdout. */
export function calibrate(cases, keyOf, scoreOf, holdoutFrom = HOLDOUT_FROM) {
  /** @type {Record<string, { hits: number, cases: number, score: number, holdoutHits: number, holdoutCases: number, holdoutRate: number | null }>} */
  const table = {};
  for (const c of cases) {
    const key = keyOf(c);
    const row = (table[key] ??= { hits: 0, cases: 0, score: 50, holdoutHits: 0, holdoutCases: 0, holdoutRate: null });
    if (c.day < holdoutFrom) {
      row.cases += 1;
      if (c.hit) row.hits += 1;
    } else {
      row.holdoutCases += 1;
      if (c.hit) row.holdoutHits += 1;
    }
  }
  for (const row of Object.values(table)) {
    row.score = scoreOf(row.hits, row.cases);
    row.holdoutRate = row.holdoutCases > 0 ? Math.round((row.holdoutHits / row.holdoutCases) * 100) : null;
  }
  return table;
}

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.slice(8)) : 0;
  const ticketArg = process.argv.find((a) => a.startsWith("--ticket="));
  const ticket = ticketArg ? Number(ticketArg.slice(9)) : 5000;
  ensureEngineBuilt(root);
  const engine = await import(pathToFileURL(join(engineDist, "index.js")).href);
  const signals = await import(pathToFileURL(join(engineDist, "dailySignals.js")).href);
  const divergence = await import(pathToFileURL(join(engineDist, "dailyDivergence.js")).href);
  const started = Date.now();
  const sizeFilter = !process.argv.includes("--no-size-filter");
  const u = loadUniverse(engine, signals, divergence, limit, { sizeFilter });

  const offsets = [0, 1, 2].map((offset) => {
    const ev = listEvidence(simulateList(u, engine, { mode: "buffered", offset, ticket }));
    return { offset, ...ev };
  });
  const main0 = offsets[0];
  const list = {
    ...main0,
    offsets: offsets.map((o) => ({ offset: o.offset, edge: r4(o.edge), t: r2(o.t), net: r4(o.net) })),
    reference: listEvidence(simulateList(u, engine, { mode: "quarterly", offset: 0, ticket })),
  };
  list.open = listProven(main0) && offsets.every((o) => o.edge != null && o.edge > 0);

  const ev = eventSamples(u, engine, ticket);
  /** @type {Record<string, any>} */
  const confirmations = {};
  for (const [key, samples] of [...ev.confirm.entries()].sort()) {
    const [side] = key.split(":");
    confirmations[key] = eventEvidence(samples, side === "buy" ? "above" : "below");
  }
  /** @type {Record<string, any>} */
  const exits = {};
  for (const [kind, samples] of Object.entries(ev.exits)) exits[kind] = eventEvidence(samples, "below");
  const buy = buyConviction(u, engine, ticket);
  const sell = calibrate(ev.sellCases, (c) => `${c.kind}/${c.band}`, engine.convictionScore);

  const doc = {
    asOf: new Date().toISOString(),
    names: u.names.size,
    sessions: u.T,
    ticket,
    rules: engine.SCANNER_RULES,
    horizonSessions: HORIZON,
    holdoutFrom: HOLDOUT_FROM,
    list: Object.fromEntries(Object.entries(list).map(([k, v]) => [k, typeof v === "number" ? r4(v) : v])),
    confirmations,
    exits,
    peakExit: "Not offered: selling at a peak lost money in all three tests run (stretched weekly verdict, RSI swing line, rich rebuy).",
    conviction: {
      buy: {
        ...buy,
        overall: r4(buy.overall),
        holdoutCorrelation: r2(buy.holdoutCorrelation),
        table: Object.fromEntries(
          Object.entries(buy.table).map(([k, v]) => [
            k,
            { ...v, expected: r4(v.expected), bigWin: r4(v.bigWin), loss: r4(v.loss), crash: r4(v.crash), holdoutMean: r4(v.holdoutMean) },
          ]),
        ),
        method:
          "Every 21 sessions, each top-30% share: rank band, volatility third (cut before 2024), at its high, on a 10-25% dip or 25%+ off it. " +
          "Expected gain = its situation's average against its own market over the next quarter after a round trip, pulled towards the overall average by 50 cases. " +
          "Score = share of pre-2024 cases whose situation expects less.",
      },
      sell: { table: sell, prior: "hits + 50 over cases + 100" },
    },
    variants: VARIANTS_NOTE,
    caveats: [
      "Today's universe leaves out companies that failed or were delisted, which flatters momentum most of all.",
      "Returns are in each share's own currency against its own market's index fund; FX moves for a UK investor are not modelled, the FX dealing charge is.",
      "A decision at one close is traded at the next close; the spread is an estimate.",
    ],
    seconds: Math.round((Date.now() - started) / 1000),
  };
  writeFileSync(outPath, `${JSON.stringify(doc, null, 1)}\n`);
  const today = todaySnapshot(u, engine, buy);
  const todayRows = today.rows.map((r) => ({ ...r, mom: r4(r.mom), r3: r4(r.r3), vol: r4(r.vol), offHigh: r4(r.offHigh) }));
  writeFileSync(todayPath, `${JSON.stringify({ ...today, rows: todayRows })}\n`);

  const pct = (v) => (v == null ? "-" : `${(v * 100).toFixed(2)}%`);
  console.log(
    `list ${list.open ? "PROVEN" : "not proven"}: edge ${pct(main0.edge)}/qtr t ${r2(main0.t)} (early ${pct(main0.early)} late ${pct(main0.late)}), ` +
      `median ${pct(main0.medianEdge)}, without best 3 ${pct(main0.edgeWithoutBest3)} (t ${r2(main0.tWithoutBest3)}), beat the average in ${main0.edgeWins}/${main0.quarters}, ` +
      `excess ${pct(main0.excess)}, net ${pct(main0.net)}, net wins ${main0.netWins}/${main0.quarters}, worst ${pct(main0.worstNet)}, ` +
      `holdout edge ${pct(main0.holdoutEdge)} net ${pct(main0.holdoutNet)} (${main0.holdoutQuarters} qtrs), trades/qtr ${r2(main0.tradesPerQuarter)}, ` +
      `offsets t ${offsets.map((o) => r2(o.t)).join("/")}`,
  );
  console.log(`reference quarterly top 10: edge ${pct(list.reference.edge)} t ${r2(list.reference.t)} net ${pct(list.reference.net)} trades/qtr ${r2(list.reference.tradesPerQuarter)}`);
  for (const [k, v] of Object.entries(confirmations)) {
    console.log(`${k}: ${v.open ? "PROVEN" : "-"} n ${v.n} edge ${pct(v.mean)} t ${v.t ?? "-"} holdout ${pct(v.holdout)}`);
  }
  for (const [k, v] of Object.entries(exits)) {
    console.log(`exit ${k}: ${v.open ? "PROVEN" : "-"} n ${v.n} edge ${pct(v.mean)} t ${v.t ?? "-"} holdout ${pct(v.holdout)}`);
  }
  const provenConf = Object.entries(confirmations).filter(([, v]) => v.open).map(([k]) => k);
  const provenExit = Object.entries(exits).filter(([, v]) => v.open).map(([k]) => k);
  // Last line is what the nightly log keeps.
  console.log(
    `scanner names ${u.names.size}: list ${list.open ? "proven" : "not proven"} (edge ${pct(main0.edge)}/qtr, t ${r2(main0.t)}, net ${pct(main0.net)}), ` +
      `confirmations proven: ${provenConf.length ? provenConf.join(", ") : "none"}; exits proven: ${provenExit.length ? provenExit.join(", ") : "none"}; ${doc.seconds}s`,
  );
  return u.names.size > 0 ? 0 : 2;
}

if (isEntry) {
  main()
    .then((code) => {
      process.exitCode = code ?? 0;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.stack ?? err.message : err);
      process.exitCode = 1;
    });
}
