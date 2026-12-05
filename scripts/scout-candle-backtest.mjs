/**
 * Does each weekly verdict (Trend broken, Turned, Flag, …) tell you anything?
 *
 * For every universe name with ten years of daily bars (the brief's cache),
 * the weekly read is taken every 13 weeks using only the bars up to that day,
 * and compared with what followed: total return over the next 26 weeks minus
 * the market's index fund over the same dates. Samples are grouped by
 * calendar quarter, and a verdict counts as evidence only with a cross-quarter
 * t of at least 2 in its direction and the earlier and later halves agreeing
 * (lib/backtest-stats.mjs). Survivorship flatters every verdict.
 *
 *   node scripts/scout-candle-backtest.mjs            # all cached names
 *   node scripts/scout-candle-backtest.mjs --limit=80
 *
 * The daily RSI divergence (engine dailyDivergence.ts) is measured on every
 * time it fired rather than every 13 weeks: the return over the next 20
 * sessions against the index, and against an ordinary day of the same
 * quarter (every 20th session of every name), since the whole universe beat
 * its index on an ordinary day. It counts as evidence only if it beats the
 * ordinary day with the same t of 2 and halves agreeing, and, for the bullish
 * side, still beats the index after an HL round trip.
 *
 * Writes data/local-persist/scout-candle-evidence.json; scout-candle.mjs
 * publishes it with the weekly scan.
 */

import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  benchmarkFor,
  benchmarkReturn,
  cohortStats,
  evidenceSummary,
  roundTripCost,
  totalReturn,
} from "./lib/backtest-stats.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const outPath = join(persistDir, "scout-candle-evidence.json");
const engineDist = join(root, "packages", "engine", "dist", "longCandle.js");
const divergenceDist = join(root, "packages", "engine", "dist", "dailyDivergence.js");
const signalsDist = join(root, "packages", "engine", "dist", "dailySignals.js");

/** Trading days in 13 and 26 weeks. */
const STEP = 65;
const HORIZON = 130;
/** A year of bars before the first read (the weekly read needs 40+ weeks). */
const FIRST = 260;

/** Which way each verdict claims: "below" = trails the index, "above" = beats it. */
export const VERDICT_DIRECTION = {
  broken: "below",
  distribution: "below",
  stretched: "below",
  turned: "above",
  rebound: "above",
  flag: "above",
  divergence: "above",
  bounce: "above",
  above: "above",
  quiet: "above",
};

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

function ensureEngine() {
  ensureEngineBuilt(root);
}

function quarterOf(day) {
  const m = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-Q${Math.ceil(m / 3)}`;
}

/**
 * One name's verdict samples.
 * @param {string} symbol
 * @param {{ bars: any[], dividends?: any[] }} chart
 * @param {{ bars: any[], dividends?: any[] } | null} bench
 * @param {(bars: any[]) => { kind: string } | null} read
 */
export function verdictSamples(symbol, chart, bench, read) {
  /** @type {Array<{ kind: string, cohort: string, x: number }>} */
  const out = [];
  const bars = chart.bars ?? [];
  for (let i = FIRST; i + HORIZON < bars.length; i += STEP) {
    const r = read(bars.slice(0, i + 1));
    if (!r) continue;
    const day = bars[i][0];
    const ret = totalReturn(bars, chart.dividends ?? [], i, i + HORIZON);
    const idx = benchmarkReturn(bench, day, bars[i + HORIZON][0]);
    if (ret == null || idx == null) continue;
    out.push({ kind: r.kind, cohort: quarterOf(day), x: ret - idx });
  }
  return out;
}

/** Sessions after a daily divergence that the return is measured over. */
const DAILY_HORIZON = 20;

/**
 * One name's daily-divergence samples and its ordinary-day baseline.
 * x is the return over the next 20 sessions minus the index's.
 * @param {string} symbol
 * @param {{ bars: any[], dividends?: any[] }} chart
 * @param {{ bars: any[], dividends?: any[] } | null} bench
 * @param {(bars: any[], side: "bullish" | "bearish") => Array<{ index: number }>} fires
 */
export function divergenceSamples(symbol, chart, bench, fires) {
  const bars = chart.bars ?? [];
  const excess = (i) => {
    if (i + DAILY_HORIZON >= bars.length) return null;
    const ret = totalReturn(bars, chart.dividends ?? [], i, i + DAILY_HORIZON);
    const idx = benchmarkReturn(bench, bars[i][0], bars[i + DAILY_HORIZON][0]);
    return ret == null || idx == null ? null : ret - idx;
  };
  /** @type {Record<"bullish" | "bearish" | "anyDay", Array<{ cohort: string, x: number }>>} */
  const out = { bullish: [], bearish: [], anyDay: [] };
  for (const side of /** @type {const} */ (["bullish", "bearish"])) {
    for (const fire of fires(bars, side)) {
      const x = excess(fire.index);
      if (x != null) out[side].push({ cohort: quarterOf(bars[fire.index][0]), x });
    }
  }
  for (let i = 30; i < bars.length; i += DAILY_HORIZON) {
    const x = excess(i);
    if (x != null) out.anyDay.push({ cohort: quarterOf(bars[i][0]), x });
  }
  return out;
}

/**
 * Evidence for one side: the edge over an ordinary day of the same quarter,
 * with the raw excess over the index and what is left after costs.
 * @param {Array<{ cohort: string, x: number, cost: number }>} samples
 * @param {Array<{ cohort: string, x: number }>} anyDay
 * @param {"above" | "below"} direction
 */
/**
 * One name's daily-signal samples: x is the return over the next 20 sessions
 * minus the index's, from the close of the day the signal fired.
 * @param {{ bars: any[], dividends?: any[] }} chart
 * @param {{ bars: any[], dividends?: any[] } | null} bench
 * @param {Array<{ id: string, index: number }>} fires
 * @returns {Map<string, Array<{ cohort: string, x: number }>>}
 */
export function dailySignalSamples(chart, bench, fires) {
  const bars = chart.bars ?? [];
  /** @type {Map<string, Array<{ cohort: string, x: number }>>} */
  const out = new Map();
  for (const fire of fires) {
    const i = fire.index;
    if (i + DAILY_HORIZON >= bars.length) continue;
    const ret = totalReturn(bars, chart.dividends ?? [], i, i + DAILY_HORIZON);
    const idx = benchmarkReturn(bench, bars[i][0], bars[i + DAILY_HORIZON][0]);
    if (ret == null || idx == null) continue;
    const list = out.get(fire.id) ?? [];
    list.push({ cohort: quarterOf(bars[i][0]), x: ret - idx });
    out.set(fire.id, list);
  }
  return out;
}

/**
 * A daily signal's evidence. A buy has to pay its round trip (as for a
 * divergence); a sell has to save more than the cost of selling, half the
 * round trip, or acting on it loses money even when the signal is real.
 * @param {Array<{ cohort: string, x: number, cost: number }>} samples
 * @param {Array<{ cohort: string, x: number }>} anyDay
 * @param {"up" | "down"} side
 */
export function dailySignalEvidence(samples, anyDay, side) {
  const ev = divergenceEvidence(samples, anyDay, side === "up" ? "above" : "below");
  if (side === "up" || !ev.open) return ev;
  const cost = ev.excess != null && ev.net != null ? ev.excess - ev.net : 0;
  return { ...ev, open: ev.mean != null && -ev.mean > cost / 2 };
}

export function divergenceEvidence(samples, anyDay, direction) {
  const base = cohortStats(anyDay);
  const baseBy = new Map(base.cohorts.map((c) => [c.cohort, c.mean]));
  const edge = samples
    .filter((s) => baseBy.has(s.cohort))
    .map((s) => ({ cohort: s.cohort, x: s.x - /** @type {number} */ (baseBy.get(s.cohort)) }));
  const raw = cohortStats(samples).mean;
  const cost = samples.length > 0 ? samples.reduce((a, s) => a + s.cost, 0) / samples.length : 0;
  const summary = evidenceSummary(cohortStats(edge), direction);
  const net = raw == null ? null : raw - cost;
  const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);
  return {
    direction,
    ...summary,
    // A buy signal also has to pay for the round trip.
    open: summary.open && (direction === "below" || (net != null && net > 0)),
    excess: r4(raw),
    net: r4(net),
    anyDay: r4(base.mean),
  };
}

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.slice(8)) : 0;
  ensureEngine();
  const engine = await import(pathToFileURL(engineDist).href);
  const divergence = await import(pathToFileURL(divergenceDist).href);
  const signals = await import(pathToFileURL(signalsDist).href);
  /** @type {Map<string, Array<{ cohort: string, x: number, cost: number }>>} */
  const bySignal = new Map();
  /** @type {Record<"bullish" | "bearish" | "anyDay", Array<{ cohort: string, x: number, cost: number }>>} */
  const daily = { bullish: [], bearish: [], anyDay: [] };
  const files = existsSync(barsDir)
    ? readdirSync(barsDir).filter((n) => n.endsWith(".json") && n !== "tickers.json")
    : [];
  const picked = limit > 0 ? files.filter((_, i) => i % Math.max(1, Math.floor(files.length / limit)) === 0).slice(0, limit) : files;
  /** @type {Map<string, any>} */
  const benches = new Map();
  const benchFor = (symbol) => {
    const code = benchmarkFor(symbol);
    if (!benches.has(code)) {
      const doc = readJson(join(barsDir, `${code.replace(/[^A-Z0-9._-]/gi, "_")}.json`));
      benches.set(code, doc?.bars?.length ? doc : null);
    }
    return benches.get(code);
  };
  /** @type {Map<string, Array<{ cohort: string, x: number }>>} */
  const byKind = new Map();
  let names = 0;
  for (const name of picked) {
    const doc = readJson(join(barsDir, name));
    if (!doc?.bars?.length || doc.extra === true) continue;
    const symbol = String(doc.symbol ?? name.replace(/\.json$/i, "")).toUpperCase();
    const bench = benchFor(symbol);
    if (!bench || ["SPY", "ISF.L", "EXSA.DE"].includes(symbol)) continue;
    names += 1;
    for (const s of verdictSamples(symbol, doc, bench, (bars) => engine.longCandleRead(bars))) {
      const list = byKind.get(s.kind) ?? [];
      list.push({ cohort: s.cohort, x: s.x });
      byKind.set(s.kind, list);
    }
    const cost = roundTripCost(symbol);
    const d = divergenceSamples(symbol, doc, bench, (bars, side) => divergence.rsiDivergenceFires(bars, side));
    for (const [id, list] of dailySignalSamples(doc, bench, signals.dailySignalFires(doc.bars))) {
      const all = bySignal.get(id) ?? [];
      for (const s of list) all.push({ ...s, cost });
      bySignal.set(id, all);
    }
    for (const key of /** @type {const} */ (["bullish", "bearish", "anyDay"])) {
      for (const s of d[key]) daily[key].push({ ...s, cost });
    }
  }
  /** @type {Record<string, object>} */
  const kinds = {};
  for (const [kind, samples] of [...byKind.entries()].sort()) {
    const direction = VERDICT_DIRECTION[kind] ?? "above";
    kinds[kind] = { direction, ...evidenceSummary(cohortStats(samples), direction) };
  }
  const doc = {
    asOf: new Date().toISOString(),
    horizonWeeks: 26,
    names,
    missingBenchmarks: ["SPY", "ISF.L", "EXSA.DE"].filter((c) => benches.has(c) && !benches.get(c)),
    kinds,
    dailySignals: {
      horizonDays: DAILY_HORIZON,
      signals: Object.fromEntries(
        Object.keys(signals.DAILY_SIGNALS).map((id) => [
          id,
          dailySignalEvidence(bySignal.get(id) ?? [], daily.anyDay, signals.DAILY_SIGNALS[id].side),
        ]),
      ),
    },
    daily: {
      horizonDays: DAILY_HORIZON,
      bullish: divergenceEvidence(daily.bullish, daily.anyDay, "above"),
      bearish: divergenceEvidence(daily.bearish, daily.anyDay, "below"),
    },
    caveat: "Today's universe leaves out companies that failed or were delisted, which flatters every verdict.",
  };
  writeFileSync(outPath, `${JSON.stringify(doc, null, 1)}\n`);
  for (const [kind, ev] of Object.entries(kinds)) {
    console.log(`${kind}: ${JSON.stringify(ev)}`);
  }
  for (const side of ["bullish", "bearish"]) {
    console.log(`daily ${side} divergence: ${JSON.stringify(doc.daily[side])}`);
  }
  // Last line is what the nightly log keeps.
  const passed = Object.entries(kinds).filter(([, ev]) => ev.open).map(([kind]) => kind);
  for (const side of ["bullish", "bearish"]) if (doc.daily[side].open) passed.push(`daily ${side} divergence`);
  for (const [id, ev] of Object.entries(doc.dailySignals.signals)) {
    console.log(`daily ${id}: ${JSON.stringify(ev)}`);
    if (ev.open) passed.push(`daily ${id}`);
  }
  console.log(`names ${names}, verdicts backed by history: ${passed.length ? passed.join(", ") : "none"}`);
  return names > 0 ? 0 : 2;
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
