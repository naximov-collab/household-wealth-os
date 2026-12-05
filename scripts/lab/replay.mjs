/**
 * Replays a scenario over the price history, the way the scanner backtest
 * replays its own list: a decision at one close is traded at the next close,
 * costs are Alex's at HL, and each session's return is compared with the
 * average ranked share and with each share's own index fund.
 *
 * The same loop scores the live record: there the decisions come from the
 * frozen nightly log instead of the scenario's rules.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hlTradeCost } from "../lib/backtest-stats.mjs";
import { quarterKey } from "../scout-scanner-backtest.mjs";

/** A repeatable number in [0, 1) from a string. */
export function seededRandom(seed) {
  return createHash("sha256").update(String(seed)).digest().readUInt32BE(0) / 2 ** 32;
}

/**
 * Per-share features on a session, cached: annualised volatility over a
 * quarter, share below the 52-week high, 1- and 3-month total returns, and
 * the bullish signals fired in the last 3 sessions.
 * @param {any} u universe from loadUniverse
 */
export function featureReader(u) {
  const cache = new Map();
  const upByName = new Map();
  for (const n of u.names.values()) {
    /** @type {Map<number, string[]>} */
    const byT = new Map();
    for (const f of n.fires) {
      if (f.side !== "up") continue;
      const list = byT.get(f.t) ?? [];
      list.push(f.id);
      byT.set(f.t, list);
    }
    upByName.set(n.symbol, byT);
  }
  return (symbol, t) => {
    const key = `${symbol}:${t}`;
    if (cache.has(key)) return cache.get(key);
    const n = u.names.get(symbol);
    let out = null;
    const i = n?.idx[t] ?? -1;
    if (n && i >= 252) {
      const tr = n.index.tr;
      let s = 0;
      let s2 = 0;
      for (let j = i - 62; j <= i; j++) {
        const x = Math.log(tr[j] / tr[j - 1]);
        s += x;
        s2 += x * x;
      }
      let hi = 0;
      for (let j = i - 251; j <= i; j++) hi = Math.max(hi, tr[j]);
      const fresh = new Set();
      for (let k = 0; k < 3; k++) for (const id of upByName.get(symbol).get(t - k) ?? []) fresh.add(id);
      out = {
        vol: Math.sqrt(Math.max(0, s2 / 63 - (s / 63) ** 2)) * Math.sqrt(252),
        offHigh: hi > 0 ? 1 - tr[i] / hi : 0,
        r1: tr[i] / tr[i - 21] - 1,
        r3: tr[i] / tr[i - 63] - 1,
        freshUp: [...fresh],
      };
    }
    cache.set(key, out);
    return out;
  };
}

/** Exit rules the lab can apply. */
export const EXIT_KINDS = ["divergence", "blowOff", "below200", "trail25", "low55"];

/**
 * Sessions an exit stays in force: a share sold on an exit cannot rejoin until
 * the rule has been quiet this long (as in scripts/scout-exit-lab.mjs).
 */
const EXIT_WAIT = 10;

/**
 * Reads exit rules per share and session from the cached daily bars:
 * - divergence: a bearish RSI divergence as drawn (engine rsiDivergenceFires);
 * - blowOff: RSI 80+ and the close 3 ATR above the 50-day average;
 * - below200: close under the 200-day average;
 * - trail25: close 25% or more under the highest close of the last 6 months;
 * - low55: close under the lowest close of the previous 55 sessions.
 * `hit(symbol, t, kind)` is true when the rule held on any of the last
 * EXIT_WAIT sessions, so a sold share also waits before it can rejoin.
 * @param {any} u
 * @param {any} engine compiled engine (filledBars, smaSeries, rsiSeries, atrSeries)
 * @param {string} barsDir
 */
export function exitReader(u, engine, barsDir) {
  const series = new Map();
  const load = (symbol) => {
    if (series.has(symbol)) return series.get(symbol);
    let out = null;
    try {
      const doc = JSON.parse(readFileSync(join(barsDir, `${symbol.replace(/[^A-Z0-9._-]/gi, "_")}.json`), "utf8"));
      const bars = engine.filledBars(doc.bars ?? []);
      const closes = bars.map((b) => b[4]);
      const n = u.names.get(symbol);
      out = {
        closes,
        sma50: engine.smaSeries(closes, 50),
        sma200: engine.smaSeries(closes, 200),
        rsi: engine.rsiSeries(closes, 14),
        atr: engine.atrSeries(bars),
        divergenceAt: new Set((n?.fires ?? []).filter((f) => f.id === "rsi-div-down").map((f) => f.t)),
      };
    } catch {
      out = null;
    }
    series.set(symbol, out);
    return out;
  };
  const holds = (s, n, t, kind) => {
    const i = n.idx[t];
    if (i < 0) return false;
    const c = s.closes[i];
    if (kind === "divergence") return s.divergenceAt.has(t);
    if (kind === "blowOff") {
      return s.rsi[i] != null && s.rsi[i] >= 80 && s.sma50[i] != null && s.atr[i] != null && c >= s.sma50[i] + 3 * s.atr[i];
    }
    if (kind === "below200") return s.sma200[i] != null && c < s.sma200[i];
    if (kind === "trail25") {
      let hi = 0;
      for (let k = Math.max(0, i - 125); k <= i; k++) hi = Math.max(hi, s.closes[k]);
      return hi > 0 && c <= hi * 0.75;
    }
    if (kind === "low55") {
      if (i < 55) return false;
      let lo = Infinity;
      for (let k = i - 55; k < i; k++) lo = Math.min(lo, s.closes[k]);
      return c < lo;
    }
    return false;
  };
  return (symbol, t, kind) => {
    const s = load(symbol);
    const n = u.names.get(symbol);
    if (!s || !n) return false;
    for (let k = 0; k < EXIT_WAIT && t - k >= 0; k++) if (holds(s, n, t - k, kind)) return true;
    return false;
  };
}

/** The decision context a scenario sees on session t. */
export function contextFor(u, feature, t, members, exits = null) {
  return {
    exitHit: (symbol, kind) => (exits ? exits(symbol, t, kind) : false),
    day: u.days[t],
    members,
    ranked: u.rankedOn(t),
    feature: (symbol) => feature(symbol, t),
    newQuarter: t > 0 && quarterKey(u.days[t]) !== quarterKey(u.days[t - 1]),
    random: seededRandom,
  };
}

/**
 * Replays holdings day by day. `decide(t, members)` returns the holdings
 * wanted after session t's close, or null for no change.
 * @param {any} u
 * @param {(t: number, members: string[]) => string[] | null} decide
 * @param {{ ticket?: number, from?: number, to?: number, size?: number }} [opts]
 */
export function replay(u, decide, opts = {}) {
  const ticket = opts.ticket ?? 5000;
  const size = opts.size ?? 10;
  const from = Math.max(opts.from ?? u.firstRanked, 1);
  const to = Math.min(opts.to ?? u.T - 1, u.T - 1);
  /** @type {string[]} */
  let members = [];
  /** @type {{ members: string[], joined: string[], left: string[] } | null} */
  let queued = null;
  /** @type {Map<string, { port: number, avg: number, ix: number, net: number, days: number }>} */
  const quarters = new Map();
  /** @type {Array<{ day: string, t: number, symbol: string }>} */
  const entries = [];
  let trades = 0;
  /** Running totals since the start, for charts: [day, ahead of the market after costs]. */
  /** @type {Array<[string, number]>} */
  const trace = [];
  let cumNet = 1;
  let cumIx = 1;
  let invested = false;
  for (let t = from; t <= to; t++) {
    const q = quarterKey(u.days[t]);
    let rp = 0;
    let ravg = 0;
    let rix = 0;
    for (const sym of members) {
      const n = u.names.get(sym);
      if (!n) continue;
      const r = n.ret[t];
      rp += Number.isFinite(r) ? r : 0;
      const mm = u.marketMean[n.market]?.[t];
      ravg += Number.isFinite(mm) ? mm : 0;
      const br = u.benchRet[n.market]?.[t];
      rix += Number.isFinite(br) ? br : 0;
    }
    if (members.length > 0) {
      rp /= members.length;
      ravg /= members.length;
      rix /= members.length;
    }
    let cost = 0;
    if (queued) {
      for (const sym of queued.joined) cost += hlTradeCost(sym, "buy", ticket) / size;
      for (const sym of queued.left) cost += hlTradeCost(sym, "sell", ticket) / size;
      for (const sym of queued.joined) entries.push({ day: u.days[t], t, symbol: sym });
      trades += queued.joined.length + queued.left.length;
      members = queued.members;
      queued = null;
    }
    if (members.length > 0 || cost > 0) {
      const acc = quarters.get(q) ?? { port: 1, avg: 1, ix: 1, net: 1, days: 0 };
      acc.port *= 1 + rp;
      acc.avg *= 1 + ravg;
      acc.ix *= 1 + rix;
      acc.net *= (1 + rp) * (1 - cost);
      acc.days += 1;
      quarters.set(q, acc);
      cumNet *= (1 + rp) * (1 - cost);
      cumIx *= 1 + rix;
      invested = true;
    }
    if (invested) trace.push([u.days[t], cumNet / cumIx - 1]);
    const next = decide(t, members);
    if (next) {
      const joined = next.filter((s) => !members.includes(s));
      const left = members.filter((s) => !next.includes(s));
      if (joined.length > 0 || left.length > 0) queued = { members: next, joined, left };
    }
  }
  const all = [...quarters.entries()].map(([quarter, v]) => ({ quarter, ...v }));
  return { quarters: all, trades, entries, members, trace };
}

/** Whole quarters only (the first and last of a replay may be partial). */
export function wholeQuarters(sim) {
  return { ...sim, quarters: sim.quarters.slice(1, -1) };
}

/**
 * A chart-sized trace: every `step`-th point plus the last, values rounded.
 * @param {Array<[string, number]>} trace
 */
export function sampleTrace(trace, step) {
  const out = trace.filter((_, k) => k % step === 0 || k === trace.length - 1);
  return out.map(([d, v]) => [d, Math.round(v * 10000) / 10000]);
}

/** A scenario's backtest replay: its own rules on every session. */
export function replayScenario(u, scenario, opts = {}) {
  const feature = featureReader(u);
  const exits = opts.exits ?? null;
  return replay(u, (t, members) => scenario.decide(contextFor(u, feature, t, members, exits)), opts);
}

/**
 * How each entry did: total return over 21, 63 and 126 sessions minus its
 * index, after an HL round trip; null where the window has not passed yet.
 */
export function entryOutcomes(u, entries, ticket = 5000) {
  return entries.map((e) => {
    const n = u.names.get(e.symbol);
    const cost = hlTradeCost(e.symbol, "buy", ticket) + hlTradeCost(e.symbol, "sell", ticket);
    const at = (h) => {
      const f = u.fwd(e.symbol, e.t, h);
      const b = n ? u.benchFwd(n.market, e.t, h) : null;
      return f == null || b == null ? null : f - b - cost;
    };
    return { day: e.day, symbol: e.symbol, m1: at(21), m3: at(63), m6: at(126) };
  });
}
