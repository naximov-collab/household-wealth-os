/**
 * Coin lab: when to be out of Bitcoin or Ether, and back in.
 *
 * Two trend rules (engine coinTrend.ts), frozen on 1 December 2026, each run
 * on BTC-GBP and ETH-GBP. Success is counted in coins: a rule that sells and
 * buys back must end with more coins than simply holding, after a 0.75% cost
 * each way. A backtest over every day of Yahoo history is the guide; a frozen,
 * hash-chained nightly record of each rule's decision is the test. Both rules
 * were picked after looking at the backtest, so only the live record is clean.
 *
 *   node scripts/coin-lab.mjs nightly    # refresh prices, backtest, log today's decisions, score (the nightly job)
 *   node scripts/coin-lab.mjs report     # plain-English summary
 *   node scripts/coin-lab.mjs verify     # check the frozen record has not been edited
 *
 * Store (data/local-persist/scanner-lab/, mirrored to ../backups/scanner-lab/):
 * coin-log.jsonl (append-only, chained), coin-bars/<symbol>.json (price cache),
 * coin-site.json (what scout-candle.mjs publishes as `cl`).
 */

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { chainedEntry, rounded, verifyChain } from "./scanner-lab.mjs";
import { seriesStats } from "./scout-scanner-backtest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const labDir = join(root, "data", "local-persist", "scanner-lab");
const barsDir = join(labDir, "coin-bars");
const mirrorDir = join(root, "..", "backups", "scanner-lab");
const paths = {
  log: join(labDir, "coin-log.jsonl"),
  site: join(labDir, "coin-site.json"),
};
const engineDist = join(root, "packages", "engine", "dist");

export const COINS = [
  { symbol: "BTC-GBP", name: "Bitcoin" },
  { symbol: "ETH-GBP", name: "Ether" },
];
/** Assumed cost of one sale or one purchase: exchange fee plus spread. */
export const COST_SIDE = 0.0075;
export const HOLDOUT_FROM = "2024-01-01";
export const RULES_FROZEN = "2026-12-01";
const VERSION = 1;
/** Quarters of live record before a verdict counts, as in the share lab. */
const VERDICT_QUARTERS = 8;
const UA = "WealthOS/0.7 (https://github.com/naximov-collab/wealth-os)";

const isEntry = Boolean(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url);

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function readLines(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}

export const quarterOf = (day) => `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;

/** Yahoo chart JSON → finished daily bars [day, o, h, l, c, v]; today's (still trading) bar is dropped. */
export function barsFromChart(json, today) {
  const r = json?.chart?.result?.[0];
  const q = r?.indicators?.quote?.[0];
  if (!r?.timestamp || !q) return null;
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    const day = new Date(r.timestamp[i] * 1000).toISOString().slice(0, 10);
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (!(o > 0) || !(c > 0) || day >= today) continue;
    if (out.length && out[out.length - 1][0] === day) out[out.length - 1] = [day, o, h ?? c, l ?? c, c, q.volume[i] ?? 0];
    else out.push([day, o, h ?? c, l ?? c, c, q.volume[i] ?? 0]);
  }
  return out.length ? out : null;
}

async function fetchBars(symbol, today) {
  const now = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=1400000000&period2=${now}&interval=1d`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) {
        const bars = barsFromChart(await res.json(), today);
        if (bars && bars.length > 400) return bars;
      }
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  return null;
}

/** Fresh bars, falling back to the cache when Yahoo fails. */
async function loadBars(symbol, today) {
  mkdirSync(barsDir, { recursive: true });
  const path = join(barsDir, `${symbol}.json`);
  const cached = readJson(path, null);
  const fresh = await fetchBars(symbol, today);
  if (fresh) {
    writeFileSync(path, `${JSON.stringify({ symbol, fetchedAt: new Date().toISOString(), bars: fresh })}\n`);
    return { bars: fresh, fresh: true };
  }
  return { bars: cached?.bars?.filter((b) => b[0] < today) ?? null, fresh: false };
}

/**
 * Follows a rule from bar `from`: start holding at that close (as does the
 * plain holder), act on each decision at the next bar's open, pay COST_SIDE a
 * side. `decisionAt(i)` is the decision known at bar i's close (null = keep).
 */
export function replayCoin(bars, decisionAt, from, { atOpen = false, startIn = true } = {}) {
  // The live record starts at an open, already in or out (out sells once).
  const entry = atOpen ? bars[from][1] : bars[from][4];
  let coins = startIn ? 1 / entry : 0;
  let cash = startIn ? 0 : 1 - COST_SIDE;
  let inn = startIn;
  let pending = null;
  let trades = 0;
  let inDays = 0;
  let peak = 0;
  let maxDd = 0;
  let holdPeak = 0;
  let holdMaxDd = 0;
  const holdCoins = 1 / entry;
  /** quarter → value of rule and holder at the quarter's last close */
  const qEnd = new Map();
  const trace = [];
  for (let i = from; i < bars.length; i++) {
    const [day, open, , , close] = bars[i];
    if (i > from && pending != null && pending !== inn) {
      if (pending) {
        coins = (cash * (1 - COST_SIDE)) / open;
        cash = 0;
      } else {
        cash = coins * open * (1 - COST_SIDE);
        coins = 0;
      }
      inn = pending;
      trades += 1;
    }
    if (inn) inDays += 1;
    const value = coins * close + cash;
    const hold = holdCoins * close;
    peak = Math.max(peak, value);
    maxDd = Math.max(maxDd, 1 - value / peak);
    holdPeak = Math.max(holdPeak, hold);
    holdMaxDd = Math.max(holdMaxDd, 1 - hold / holdPeak);
    qEnd.set(quarterOf(day), { day, value, hold });
    trace.push([day, value / hold - 1]);
    const d = decisionAt(i);
    if (d != null) pending = d;
  }
  const last = bars.length - 1;
  const value = coins * bars[last][4] + cash;
  return {
    from: bars[from][0],
    coinsVsHold: value / (holdCoins * bars[last][4]),
    trades,
    inShare: inDays / (last - from + 1),
    maxDd,
    holdMaxDd,
    inNow: inn,
    quarterEnds: [...qEnd.entries()].map(([quarter, v]) => ({ quarter, ...v })),
    trace,
  };
}

/**
 * Whole quarters only: each quarter's change in coins against holding, in log
 * terms (ln rule growth − ln holding growth), so quarters add up to the final
 * coin count. Plain percentage differences would let a +200% quarter outweigh
 * an −80% one the rule sidestepped.
 */
export function quarterEdges(sim, startQuarter) {
  const q = sim.quarterEnds;
  const out = [];
  for (let k = 1; k < q.length; k++) {
    // The last one is still running; the first starts mid-quarter.
    if (k === q.length - 1 || q[k - 1].quarter < startQuarter) continue;
    out.push({ quarter: q[k].quarter, edge: Math.log(q[k].value / q[k - 1].value) - Math.log(q[k].hold / q[k - 1].hold) });
  }
  return out;
}

const LEVEL = 1e-6;

export function edgeStats(edges) {
  const xs = edges.map((e) => e.edge);
  const s = seriesStats(xs);
  const hold = edges.filter((e) => e.quarter >= quarterOf(HOLDOUT_FROM)).map((e) => e.edge);
  const holdout = hold.length ? hold.reduce((a, b) => a + b, 0) / hold.length : null;
  return {
    quarters: xs.length,
    edge: s.mean,
    t: s.t,
    early: s.early,
    late: s.late,
    ahead: xs.filter((x) => x > LEVEL).length,
    level: xs.filter((x) => Math.abs(x) <= LEVEL).length,
    behind: xs.filter((x) => x < -LEVEL).length,
    holdoutQuarters: hold.length,
    holdoutEdge: holdout,
  };
}

export const coinProven = (st) =>
  st.t != null && st.t >= 2 && (st.early ?? 0) > 0 && (st.late ?? 0) > 0 && (st.holdoutEdge ?? 0) > 0;

/** One rule on one coin over every day of history. */
export function backtestCoin(engine, bars, rule) {
  const wants = engine.coinTrendWants(bars, rule);
  const from = wants.findIndex((w) => w != null);
  const sim = replayCoin(bars, (i) => wants[i], from);
  const st = edgeStats(quarterEdges(sim, quarterOf(sim.from)));
  const years = (bars.length - from) / 365.25;
  return {
    from: sim.from,
    years,
    coinsVsHold: sim.coinsVsHold,
    ...st,
    tradesPerYear: sim.trades / years,
    inShare: sim.inShare,
    maxDd: sim.maxDd,
    holdMaxDd: sim.holdMaxDd,
    proven: coinProven(st),
    // Monthly points: coins against holding since the start (0 = the same).
    curve: sim.trace.filter((_, k, a) => k % 30 === 0 || k === a.length - 1),
  };
}

export const chapterOf = (symbol, rule) => `${symbol}:${rule}:v${VERSION}`;

/** Today's decision for every coin and rule not yet logged for this bar. */
export function logCoins(engine, barsBySymbol, entries, now = new Date()) {
  const added = [];
  let last = entries[entries.length - 1] ?? null;
  for (const { symbol } of COINS) {
    const bars = barsBySymbol[symbol];
    if (!bars?.length) continue;
    const day = bars[bars.length - 1][0];
    for (const { id } of engine.COIN_TREND_RULES) {
      const chapter = chapterOf(symbol, id);
      const prior = entries.concat(added).filter((e) => e.chapter === chapter).pop();
      if (prior && prior.date >= day) continue;
      const wants = engine.coinTrendWants(bars, id);
      const want = wants[wants.length - 1];
      if (want == null) continue;
      const entry = chainedEntry(
        { date: day, chapter, coin: symbol, rule: id, version: VERSION, in: want, close: bars[bars.length - 1][4], loggedAt: now.toISOString() },
        last,
      );
      added.push(entry);
      last = entry;
    }
  }
  return added;
}

/**
 * Scores one chapter from its frozen lines: each decision fills at the open of
 * the first bar dated after the day it was logged, so nothing is backfilled.
 */
export function scoreCoinLive(bars, lines) {
  if (!lines.length) return null;
  const fills = lines.map((e) => ({ fillAfter: e.loggedAt.slice(0, 10), in: e.in }));
  const start = bars.findIndex((b) => b[0] > fills[0].fillAfter);
  if (start < 0) return { since: lines[0].date, sessions: 0, coinsVsHold: null, wholeQuarters: 0, verdict: coinVerdict(null), curve: [], inNow: lines[0].in };
  // Later decisions: known at the bar dated on or before the day they were
  // logged, so they fill at the next open. The first one sets the start.
  const decisionAt = (i) => {
    const next = bars[i + 1];
    if (!next) return null;
    let d = null;
    for (const f of fills.slice(1)) if (f.fillAfter >= bars[i][0] && f.fillAfter < next[0]) d = f.in;
    return d;
  };
  const adjusted = replayCoin(bars, decisionAt, start, { atOpen: true, startIn: fills[0].in });
  const edges = quarterEdges(adjusted, quarterOf(bars[start][0]));
  const st = edgeStats(edges);
  const live = {
    since: bars[start][0],
    sessions: bars.length - start,
    coinsVsHold: adjusted.coinsVsHold,
    wholeQuarters: st.quarters,
    ahead: st.ahead,
    behind: st.behind,
    t: st.t,
    inNow: lines[lines.length - 1].in,
    curve: adjusted.trace.filter((_, k, a) => k % 7 === 0 || k === a.length - 1),
  };
  return { ...live, verdict: coinVerdict(live) };
}

const pct = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`;

export function coinVerdict(live) {
  if (!live || live.sessions === 0) return "Not started: no live record yet.";
  const weeks = Math.round(live.sessions / 7);
  if (live.wholeQuarters < 2) return `Too early to judge: ${weeks} weeks of live record.`;
  const base = `Live for ${live.wholeQuarters} whole quarters: ${pct(live.coinsVsHold - 1)} coins against holding, ahead in ${live.ahead} of ${live.wholeQuarters} quarters`;
  if (live.wholeQuarters < VERDICT_QUARTERS) return `${base}. First read only; the verdict comes after ${VERDICT_QUARTERS} quarters.`;
  return live.t != null && live.t >= 2 && live.coinsVsHold > 1
    ? `${base}. Proven live.`
    : live.coinsVsHold > 1
      ? `${base}. Not proven: ahead, but not by enough to rule out luck.`
      : `${base}. Did not work live.`;
}

/** What the website shows: each coin's state on both rules, the backtests and the live record. */
export function sitePayload(engine, barsBySymbol, backtests, live, asOf = new Date().toISOString()) {
  return rounded({
    asOf,
    cost: COST_SIDE,
    frozen: RULES_FROZEN,
    note: "Both rules were chosen after looking at this backtest, so only the live record is a clean test.",
    coins: COINS.flatMap(({ symbol, name }) => {
      const bars = barsBySymbol[symbol];
      if (!bars?.length) return [];
      return [
        {
          symbol,
          name,
          rules: engine.COIN_TREND_RULES.map((r) => {
            const now = engine.coinTrendNow(bars, r.id);
            const bt = backtests[chapterOf(symbol, r.id)];
            const lv = live[chapterOf(symbol, r.id)];
            return {
              id: r.id,
              name: r.name,
              rules: r.rules,
              now: now ? { in: now.in, since: now.since, average: now.average, close: now.close } : null,
              backtest: bt
                ? {
                    from: bt.from,
                    years: bt.years,
                    coinsVsHold: bt.coinsVsHold,
                    quarters: bt.quarters,
                    t: bt.t,
                    ahead: bt.ahead,
                    level: bt.level,
                    behind: bt.behind,
                    holdoutEdge: bt.holdoutEdge,
                    tradesPerYear: bt.tradesPerYear,
                    inShare: bt.inShare,
                    maxDd: bt.maxDd,
                    holdMaxDd: bt.holdMaxDd,
                    proven: bt.proven,
                    curve: bt.curve,
                  }
                : null,
              live: lv
                ? { since: lv.since, sessions: lv.sessions, coinsVsHold: lv.coinsVsHold, wholeQuarters: lv.wholeQuarters, verdict: lv.verdict, curve: lv.curve }
                : null,
            };
          }),
        },
      ];
    }),
  });
}

function mirror() {
  try {
    mkdirSync(mirrorDir, { recursive: true });
    for (const p of Object.values(paths)) if (existsSync(p)) copyFileSync(p, join(mirrorDir, p.split(/[\\/]/).pop()));
  } catch {
    /* the mirror is a convenience; the store itself is the record */
  }
}

async function main() {
  const [cmd = "report"] = process.argv.slice(2);
  mkdirSync(labDir, { recursive: true });
  if (cmd === "verify") {
    const v = verifyChain(readLines(paths.log));
    console.log(v.ok ? `coin record intact: ${v.lines} lines` : `coin record NOT intact at line ${v.at + 1}: ${v.reason}`);
    return v.ok ? 0 : 1;
  }
  if (cmd === "report") {
    const site = readJson(paths.site, null);
    if (!site) {
      console.log("No coin lab yet: run node scripts/coin-lab.mjs nightly");
      return 0;
    }
    for (const c of site.coins) {
      for (const r of c.rules) {
        const bt = r.backtest;
        console.log(
          `${c.name}, ${r.name}: now ${r.now?.in ? "in" : "out"} since ${r.now?.since}. Backtest from ${bt?.from}: ${bt ? `${bt.coinsVsHold.toFixed(2)}x coins vs holding, ahead ${bt.ahead} / level ${bt.level} / behind ${bt.behind} of ${bt.quarters} quarters, t ${bt.t?.toFixed(2)}, ${bt.proven ? "PASSES" : "not proven"}` : "-"}. Live: ${r.live?.verdict ?? "-"}`,
        );
      }
    }
    return 0;
  }

  ensureEngineBuilt(root);
  const engine = await import(pathToFileURL(join(engineDist, "index.js")).href);
  const today = new Date().toISOString().slice(0, 10);
  const barsBySymbol = {};
  let stale = 0;
  for (const { symbol } of COINS) {
    const { bars, fresh } = await loadBars(symbol, today);
    if (bars) barsBySymbol[symbol] = bars;
    if (!fresh) stale += 1;
  }
  if (!Object.keys(barsBySymbol).length) throw new Error("no coin prices (Yahoo failed and no cache)");

  const backtests = {};
  for (const { symbol } of COINS) {
    const bars = barsBySymbol[symbol];
    if (!bars) continue;
    for (const { id } of engine.COIN_TREND_RULES) backtests[chapterOf(symbol, id)] = backtestCoin(engine, bars, id);
  }

  const entries = readLines(paths.log);
  const chain = verifyChain(entries);
  if (!chain.ok) throw new Error(`frozen coin record broken at line ${chain.at + 1}: ${chain.reason}`);
  let added = [];
  // Only log on fresh prices, so a Yahoo outage never logs yesterday's decision twice.
  if (cmd === "nightly" && stale === 0) {
    added = logCoins(engine, barsBySymbol, entries);
    for (const e of added) appendFileSync(paths.log, `${JSON.stringify(e)}\n`);
  }
  const all = [...entries, ...added];
  const live = {};
  for (const chapter of new Set(all.map((e) => e.chapter))) {
    const lines = all.filter((e) => e.chapter === chapter);
    const bars = barsBySymbol[lines[0].coin];
    if (bars) live[chapter] = scoreCoinLive(bars, lines);
  }
  writeFileSync(paths.site, `${JSON.stringify(sitePayload(engine, barsBySymbol, backtests, live))}\n`);
  mirror();
  const states = COINS.filter((c) => barsBySymbol[c.symbol])
    .map((c) => `${c.symbol} ${engine.COIN_TREND_RULES.map((r) => `${r.id}=${engine.coinTrendNow(barsBySymbol[c.symbol], r.id)?.in ? "in" : "out"}`).join(" ")}`)
    .join("; ");
  console.log(`coin lab: logged ${added.length} decisions, record ${all.length} lines${stale ? `, ${stale} coin(s) on cached prices` : ""}; ${states}`);
  return 0;
}

if (isEntry) {
  main()
    .then((code) => {
      process.exitCode = code ?? 0;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
