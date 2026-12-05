/**
 * Which exit rule, if any, improves the market scanner's list?
 *
 * Each rule runs inside the real list replay (scout-scanner-backtest.mjs
 * `simulateList`): a share the rule flags is sold at the next close with HL
 * costs, waits 10 sessions and until the rule clears before it can rejoin,
 * and its place is filled from the ranking. The rule is judged by what it does
 * to the whole list against the list without it:
 * - growth a year, worst fall, return per unit of risk;
 * - quarter by quarter, the difference in result after costs (non-overlapping
 *   quarters, so a t of 2 means it reliably helps), and the 2024+ holdout.
 *
 * Then, per position: every time a rule fires on a share in the list's zone
 * (top 30), "sell now and hold the index" against "keep it", over the next 3
 * and 6 months, after the cost of selling: how often selling helped, the
 * loss avoided when it did and the gain missed when it did not.
 *
 *   node scripts/scout-exit-lab.mjs
 *
 * Writes data/local-persist/scout-exit-evidence.json. Nothing is published.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { cohortStats, evidenceSummary, hlTradeCost } from "./lib/backtest-stats.mjs";
import {
  HOLDOUT_FROM,
  listEvidence,
  loadUniverse,
  quarterKey,
  riskStats,
  seriesStats,
  simulateList,
} from "./scout-scanner-backtest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const outPath = join(persistDir, "scout-exit-evidence.json");
const engineDist = join(root, "packages", "engine", "dist");

const isEntry = Boolean(
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

/** "state": flagged while true; "event": flagged on the day it fires. */
export const EXIT_RULES = {
  trend50: { kind: "state", label: "Close under the 50-day average" },
  trend100: { kind: "state", label: "Close under the 100-day average" },
  trend200: { kind: "state", label: "Close under the 200-day average" },
  channel20: { kind: "event", label: "Close under the 20-day low" },
  channel55: { kind: "event", label: "Close under the 55-day low" },
  chandelier: { kind: "state", label: "Chandelier: 3 ATR under the 22-day high" },
  atrTrail: { kind: "state", label: "4 ATR under the 3-month high" },
  trail20: { kind: "state", label: "20% off the 6-month high" },
  trail25: { kind: "state", label: "25% off the 6-month high" },
  momentumOff: { kind: "state", label: "6-month return turns negative" },
  divergence: { kind: "event", label: "Bearish RSI divergence (as drawn)" },
  divergenceStrict: { kind: "event", label: "Bearish RSI divergence (first high 70+)" },
  divergenceBreak: { kind: "event", label: "Bearish RSI divergence, then a close under the 20-day average" },
  blowOff: { kind: "event", label: "Blow-off: RSI 80+ and 3 ATR above the 50-day average" },
  marketRegime: { kind: "state", label: "Market under its 200-day average (all shares of that market)" },
};

/**
 * Bearish RSI(14) divergence as drawn on a chart: two RSI highs 5–60 sessions
 * apart, a higher price high and a lower RSI high (by 2+ points), the first
 * RSI high at 60 or more; known three sessions after the second high.
 * @param {Array<[string, number, number, number, number, number]>} bars
 * @param {Array<number | null>} rsi
 */
export function bearishDivergences(bars, rsi) {
  const P = 3;
  const piv = [];
  for (let i = P; i < bars.length - P; i++) {
    const v = rsi[i];
    if (v == null) continue;
    let ok = true;
    for (let k = 1; k <= P && ok; k++) {
      const a = rsi[i - k];
      const b = rsi[i + k];
      if (a == null || b == null || !(v > a && v >= b)) ok = false;
    }
    if (ok) piv.push(i);
  }
  const out = [];
  for (let j = 1; j < piv.length; j++) {
    const b = piv[j];
    for (let m = j - 1; m >= 0; m--) {
      const a = piv[m];
      if (b - a > 60) break;
      if (b - a < 5) continue;
      let ha = 0;
      let hb = 0;
      for (let k = a - P; k <= a + P; k++) ha = Math.max(ha, bars[k][2]);
      for (let k = b - P; k <= b + P; k++) hb = Math.max(hb, bars[k][2]);
      if (rsi[a] >= 60 && hb > ha && rsi[b] < rsi[a] - 2) out.push(b + P);
      break;
    }
  }
  return out;
}

/** Rolling max/min of `values` over the `n` bars before i (not including i). */
function priorExtreme(values, i, n, max) {
  let v = max ? -Infinity : Infinity;
  for (let k = Math.max(0, i - n); k < i; k++) v = max ? Math.max(v, values[k]) : Math.min(v, values[k]);
  return v;
}

/**
 * Per share, per session on the calendar: which rules flag it.
 * @returns {Map<string, Record<string, Uint8Array>>}
 */
function ruleStates(u, engine) {
  const { T } = u;
  /** @type {Map<string, Record<string, Uint8Array>>} */
  const states = new Map();
  // Market regime per index: its close under its own 200-day average.
  /** @type {Record<string, Uint8Array>} */
  const regime = {};
  for (const code of ["SPY", "ISF.L", "EXSA.DE"]) {
    const doc = JSON.parse(readFileSync(join(barsDir, `${code}.json`), "utf8"));
    const closes = doc.bars.map((b) => b[4]);
    const sma = engine.smaSeries(closes, 200);
    const flag = new Uint8Array(T);
    let j = -1;
    for (let t = 0; t < T; t++) {
      while (j + 1 < doc.bars.length && doc.bars[j + 1][0] <= u.days[t]) j += 1;
      if (j >= 0 && sma[j] != null && closes[j] < sma[j]) flag[t] = 1;
    }
    regime[code] = flag;
  }
  for (const n of u.names.values()) {
    const doc = JSON.parse(readFileSync(join(barsDir, `${n.symbol.replace(/[^A-Z0-9._-]/gi, "_")}.json`), "utf8"));
    const bars = engine.filledBars(doc.bars);
    const c = bars.map((b) => b[4]);
    const h = bars.map((b) => b[2]);
    const l = bars.map((b) => b[3]);
    const sma20 = engine.smaSeries(c, 20);
    const sma50 = engine.smaSeries(c, 50);
    const sma100 = engine.smaSeries(c, 100);
    const sma200 = engine.smaSeries(c, 200);
    const atr14 = engine.atrSeries(bars, 14);
    const atr22 = engine.atrSeries(bars, 22);
    const rsi = engine.rsiSeries(c, 14);
    const tr = n.index.tr;
    const divAt = new Set(bearishDivergences(bars, rsi));
    const strictAt = new Set(n.fires.filter((f) => f.id === "rsi-div-down").map((f) => f.t));
    /** Bar index -> per-bar flags. */
    const atBar = (i, rule) => {
      switch (rule) {
        case "trend50":
          return sma50[i] != null && c[i] < sma50[i];
        case "trend100":
          return sma100[i] != null && c[i] < sma100[i];
        case "trend200":
          return sma200[i] != null && c[i] < sma200[i];
        case "channel20":
          return i >= 20 && c[i] < priorExtreme(l, i, 20, false);
        case "channel55":
          return i >= 55 && c[i] < priorExtreme(l, i, 55, false);
        case "chandelier":
          return atr22[i] != null && i >= 22 && c[i] < Math.max(...h.slice(i - 21, i + 1)) - 3 * atr22[i];
        case "atrTrail":
          return atr14[i] != null && i >= 63 && c[i] < priorExtreme(c, i + 1, 63, true) - 4 * atr14[i];
        case "trail20":
          return i >= 126 && c[i] < 0.8 * priorExtreme(c, i + 1, 126, true);
        case "trail25":
          return i >= 126 && c[i] < 0.75 * priorExtreme(c, i + 1, 126, true);
        case "momentumOff":
          return i >= 126 && tr[i] / tr[i - 126] - 1 < 0;
        case "divergence":
          return divAt.has(i);
        case "divergenceBreak": {
          if (!(sma20[i] != null && c[i] < sma20[i] && sma20[i - 1] != null && c[i - 1] >= sma20[i - 1])) return false;
          for (let k = 0; k <= 15; k++) if (divAt.has(i - k)) return true;
          return false;
        }
        case "blowOff":
          return rsi[i] != null && rsi[i] >= 80 && sma50[i] != null && atr14[i] != null && c[i] > sma50[i] + 3 * atr14[i];
        default:
          return false;
      }
    };
    /** @type {Record<string, Uint8Array>} */
    const rec = {};
    for (const rule of Object.keys(EXIT_RULES)) {
      const flag = new Uint8Array(T);
      if (rule === "marketRegime") flag.set(regime[n.market] ?? new Uint8Array(T));
      else if (rule === "divergenceStrict") for (const t of strictAt) flag[t] = 1;
      else {
        for (let t = 1; t < T; t++) {
          const i = n.idx[t];
          if (i < 0) continue;
          // An event counts once, on the session its bar first appears.
          if (EXIT_RULES[rule].kind === "event" && i === n.idx[t - 1]) continue;
          if (atBar(i, rule)) flag[t] = 1;
        }
      }
      rec[rule] = flag;
    }
    states.set(n.symbol, rec);
  }
  return states;
}

/**
 * Per position: when a rule starts flagging a share in the top 30, sell now
 * (and hold the index) against keep, over `h` sessions, after the cost of
 * selling. Positive = selling helped.
 */
function positionSamples(u, states, rule, h, ticket) {
  const out = [];
  for (const n of u.names.values()) {
    const flag = states.get(n.symbol)[rule];
    const rank = u.rank.get(n.symbol);
    const sellCost = hlTradeCost(n.symbol, "sell", ticket);
    let lastAt = -Infinity;
    for (let t = 1; t + h < u.T; t++) {
      // A state rule counts when it switches on; at most once a quarter per share.
      if (!flag[t] || (EXIT_RULES[rule].kind === "state" && flag[t - 1]) || t - lastAt < 63) continue;
      if (!(rank[t] > 0 && rank[t] <= 30)) continue;
      const f = u.fwd(n.symbol, t, h);
      const b = u.benchFwd(n.market, t, h);
      if (f == null || b == null) continue;
      lastAt = t;
      out.push({ cohort: quarterKey(u.days[t]), day: u.days[t], x: b - f - sellCost });
    }
  }
  return out;
}

function positionSummary(samples) {
  const ev = evidenceSummary(cohortStats(samples), "above");
  const helped = samples.filter((s) => s.x > 0);
  const hurt = samples.filter((s) => s.x <= 0);
  const avg = (xs) => (xs.length ? xs.reduce((a, s) => a + s.x, 0) / xs.length : null);
  const hold = samples.filter((s) => s.day >= HOLDOUT_FROM);
  return {
    n: samples.length,
    mean: ev.mean,
    t: ev.t,
    early: ev.early,
    late: ev.late,
    open: ev.open && (avg(hold) ?? 0) > 0,
    helpedShare: samples.length ? helped.length / samples.length : null,
    avoidedWhenRight: avg(helped),
    missedWhenWrong: avg(hurt),
    holdout: avg(hold),
  };
}

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

async function main() {
  const ticket = 5000;
  ensureEngineBuilt(root);
  const engine = await import(pathToFileURL(join(engineDist, "index.js")).href);
  const signals = await import(pathToFileURL(join(engineDist, "dailySignals.js")).href);
  const divergence = await import(pathToFileURL(join(engineDist, "dailyDivergence.js")).href);
  const started = Date.now();
  const u = loadUniverse(engine, signals, divergence, 0, { sizeFilter: true });
  const states = ruleStates(u, engine);

  const baseSim = simulateList(u, engine, { mode: "buffered", offset: 0, ticket });
  const base = { ...listEvidence(baseSim), ...riskStats(baseSim.daily.net) };
  const index = riskStats(baseSim.daily.ix);
  const baseNet = new Map(baseSim.quarters.map((q) => [q.quarter, q.net - q.ix]));

  /** @type {Record<string, any>} */
  const rules = {};
  for (const [rule, meta] of Object.entries(EXIT_RULES)) {
    const blocked = (sym, t) => states.get(sym)?.[rule]?.[t] === 1;
    const sim = simulateList(u, engine, { mode: "buffered", offset: 0, ticket, blocked });
    const ev = listEvidence(sim);
    const risk = riskStats(sim.daily.net);
    // Paired by quarter: the rule's result after costs minus the plain list's.
    const diffs = sim.quarters
      .filter((q) => baseNet.has(q.quarter))
      .map((q) => ({ quarter: q.quarter, d: q.net - q.ix - baseNet.get(q.quarter) }));
    const d = seriesStats(diffs.map((x) => x.d));
    const dh = seriesStats(diffs.filter((x) => x.quarter >= HOLDOUT_FROM.slice(0, 4)).map((x) => x.d));
    rules[rule] = {
      label: meta.label,
      cagr: r4(risk.cagr),
      maxDrawdown: r4(risk.maxDrawdown),
      sharpe: r2(risk.sharpe),
      netPerQuarter: r4(ev.net),
      worstQuarter: r4(ev.worstNet),
      tradesPerQuarter: r2(ev.tradesPerQuarter),
      vsList: { perQuarter: r4(d.mean), t: r2(d.t), early: r4(d.early), late: r4(d.late), wins: d.wins, quarters: d.n, holdout: r4(dh.mean) },
      position3m: positionSummary(positionSamples(u, states, rule, 63, ticket)),
      position6m: positionSummary(positionSamples(u, states, rule, 126, ticket)),
    };
  }

  const doc = {
    asOf: new Date().toISOString(),
    names: u.names.size,
    ticket,
    holdoutFrom: HOLDOUT_FROM,
    index: { cagr: r4(index.cagr), maxDrawdown: r4(index.maxDrawdown), sharpe: r2(index.sharpe) },
    list: {
      cagr: r4(base.cagr),
      maxDrawdown: r4(base.maxDrawdown),
      sharpe: r2(base.sharpe),
      netPerQuarter: r4(base.net),
      worstQuarter: r4(base.worstNet),
      tradesPerQuarter: r2(base.tradesPerQuarter),
    },
    rules,
    method:
      "Each rule runs inside the buffered top-10 list replay (decisions traded at the next close, HL costs, 10-session wait before rejoining). " +
      "vsList: per quarter, the rule's result after costs minus the plain list's; t across non-overlapping quarters. " +
      "position: when a rule first flags a top-30 share, index return minus the share's over the next 3 or 6 months, minus the cost of selling (positive = selling helped).",
    caveats: [
      "Today's universe leaves out companies that failed or were delisted; exits that avoid collapses are understated, momentum is flattered.",
      "Cash earns nothing in the replay; in practice it would earn interest.",
    ],
    seconds: Math.round((Date.now() - started) / 1000),
  };
  writeFileSync(outPath, `${JSON.stringify(doc, null, 1)}\n`);
  const pct = (v, dp = 1) => (v == null ? "-" : `${(v * 100).toFixed(dp)}%`);
  console.log(`index (equal mix of the list's markets): ${pct(index.cagr)}/yr, worst fall ${pct(index.maxDrawdown)}, risk-adjusted ${r2(index.sharpe)}`);
  console.log(`plain list: ${pct(base.cagr)}/yr, worst fall ${pct(base.maxDrawdown)}, risk-adjusted ${r2(base.sharpe)}, trades/qtr ${r2(base.tradesPerQuarter)}`);
  for (const [rule, v] of Object.entries(rules)) {
    console.log(
      `${rule.padEnd(17)} ${pct(v.cagr).padStart(6)}/yr fall ${pct(v.maxDrawdown).padStart(6)} RA ${String(v.sharpe).padStart(5)} | vs list ${pct(v.vsList.perQuarter, 2)}/qtr t ${v.vsList.t} won ${v.vsList.wins}/${v.vsList.quarters} holdout ${pct(v.vsList.holdout, 2)} | ` +
        `sell-vs-keep 6m: helped ${pct(v.position6m.helpedShare, 0)}, avg ${pct(v.position6m.mean)} (t ${v.position6m.t}), +${pct(v.position6m.avoidedWhenRight, 0)} when right / ${pct(v.position6m.missedWhenWrong, 0)} when wrong, n ${v.position6m.n}`,
    );
  }
  console.log(`exit lab names ${u.names.size}, ${Object.keys(rules).length} rules, ${doc.seconds}s`);
  return 0;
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
