/**
 * Does any textbook stock-picking composite beat an ordinary day of the same
 * quarter, after HL costs, on Wealth OS's universe?
 *
 * Composites, each ranked within its market (the index fund it is measured
 * against: SPY, ISF.L or EXSA.DE):
 * - momentum: total return from 12 months to 1 month before the formation day;
 * - quality: free-cash-flow margin and cash-backed earnings (low accruals),
 *   from SEC annuals as filed by the day before formation (US names only);
 * - value: earnings yield and free-cash-flow yield, same point-in-time annuals;
 * - lowvol: lowest daily volatility over the past year;
 * - blend: the mean of the four percentile ranks, on names that have all four.
 *
 * Each is held as a top decile and a top quintile, re-formed monthly or
 * quarterly (formation on SPY's last session of the month). A pick's sample is
 * its total return to the next formation day minus its index fund over the same
 * dates; the ordinary-day baseline is every rankable name of the same
 * composite on the same days. As in the daily-divergence pass of
 * scout-candle-backtest.mjs, the edge over that baseline is tested across
 * quarters (t of at least 2, earlier and later halves agreeing), and a
 * composite opens only if it also beats the index after costs.
 *
 * Costs: half an HL round trip when a name enters the pick and half when it
 * leaves, so a name held for a year pays once, not twelve times.
 *
 * Split units: Yahoo bars and dividends are adjusted for every later split,
 * but SEC per-share figures are in the units of the day they were filed. A
 * name that later split would look cheap, and names split because they rose,
 * so every as-filed per-share figure is restated to today's units with the
 * splits read off later filings' restatements.
 *
 * Today's universe leaves out names that failed or were delisted, which
 * flatters every composite, momentum and value most of all.
 *
 *   node scripts/scout-composite-backtest.mjs            # all cached names
 *   node scripts/scout-composite-backtest.mjs --limit=150
 *   node scripts/scout-composite-backtest.mjs --splits=AAPL,NVDA   # check split handling
 *
 * Writes data/local-persist/scout-composite-evidence.json. Nothing is published.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  barIndexOnOrBefore,
  benchmarkFor,
  benchmarkReturn,
  roundTripCost,
  totalReturn,
} from "./lib/backtest-stats.mjs";
import { annualsAsOf } from "./lib/scout-brief-measure.mjs";
import { divergenceEvidence } from "./scout-candle-backtest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const secDir = join(persistDir, "scout-brief-sec");
const outPath = join(persistDir, "scout-composite-evidence.json");

const BENCHMARKS = ["SPY", "ISF.L", "EXSA.DE"];
/** Sessions in a year and a month. */
const YEAR = 252;
const MONTH = 21;
/** A formation day needs a year and a month of bars behind it. */
const LOOKBACK = YEAR + MONTH;
/** A name's bar this many days before the formation day is stale. */
const STALE_DAYS = 5;
/** A daily move beyond this is treated as a bad print (pence/pounds, nulls). */
const GLITCH_MOVE = 0.5;
/** Annuals older than this (fiscal year end to formation) are not used. */
const ANNUAL_MAX_AGE_DAYS = 550;
/** Fewest rankable names in a market on a day before a composite picks there. */
const MIN_RANKABLE = { momentum: 20, lowvol: 20, quality: 100, value: 100, blend: 100 };

export const COMPOSITES = ["momentum", "quality", "value", "lowvol", "blend"];
export const CUTS = { decile: 0.1, quintile: 0.2 };
/** Formation every month, or every third (quarter-end) month. */
export const REBALANCES = { monthly: 1, quarterly: 3 };
const PHASES = ["Mar/Jun/Sep/Dec", "Jan/Apr/Jul/Oct", "Feb/May/Aug/Nov"];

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

export function quarterOf(day) {
  const m = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-Q${Math.ceil(m / 3)}`;
}

function plusDays(day, n) {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t + n * 86_400_000).toISOString().slice(0, 10) : day;
}

function daysBetween(a, b) {
  return (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
}

/**
 * Last session of each calendar month (the formation calendar).
 * @param {Array<[string, number, number, number, number, number]>} bars
 */
export function monthEndDays(bars) {
  /** @type {Map<string, string>} */
  const months = new Map();
  for (const bar of bars ?? []) {
    if (bar?.[0] && bar[4] > 0) months.set(bar[0].slice(0, 7), bar[0]);
  }
  return [...months.values()].sort();
}

/**
 * True when bars from..to all have a close and no day moves more than 50%.
 * @param {any[]} bars
 */
export function cleanWindow(bars, from, to) {
  if (from < 0 || to >= bars.length) return false;
  for (let k = from; k <= to; k++) {
    const c = bars[k]?.[4];
    if (!(c > 0)) return false;
    if (k > from) {
      const move = c / bars[k - 1][4] - 1;
      if (Math.abs(move) > GLITCH_MOVE) return false;
    }
  }
  return true;
}

/**
 * 12-1 momentum: total return from a year before bar i to a month before it.
 * Uses nothing after bar i - 21.
 * @param {any[]} bars
 * @param {Array<{ date: string, amount: number }>} dividends
 */
export function momentum121(bars, dividends, i) {
  if (i < LOOKBACK - 1 || !cleanWindow(bars, i - YEAR, i - MONTH)) return null;
  return totalReturn(bars, dividends, i - YEAR, i - MONTH);
}

/**
 * Daily volatility over the year to bar i. Null when the window has bad
 * prints, too few closes, or so many flat days that the series looks stale.
 * @param {any[]} bars
 */
export function trailingVol(bars, i) {
  if (i < YEAR || !cleanWindow(bars, i - YEAR, i)) return null;
  /** @type {number[]} */
  const rets = [];
  let flat = 0;
  for (let k = i - YEAR + 1; k <= i; k++) {
    const r = Math.log(bars[k][4] / bars[k - 1][4]);
    if (r === 0) flat += 1;
    rets.push(r);
  }
  if (rets.length < 200 || flat > rets.length * 0.2) return null;
  const m = rets.reduce((a, b) => a + b, 0) / rets.length;
  const v = rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(v);
}

/** Split ratios a share count can be restated by (new shares per old). */
const SPLIT_RATIOS = [1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 40, 50];

function niceRatio(r) {
  if (!(r > 0)) return null;
  const forward = r >= 1 ? r : 1 / r;
  const hit = SPLIT_RATIOS.find((s) => Math.abs(forward / s - 1) <= 0.06);
  return hit == null ? null : r >= 1 ? hit : 1 / hit;
}

/**
 * Stock splits read off restatements: when a later filing restates the same
 * fiscal year's share count up (or EPS down) by a split ratio, the split fell
 * between the two filings. `after` is the last filing in the old units.
 * @param {{ shares?: any[], eps?: any[] } | null} annuals
 * @returns {Array<{ after: string, filed: string, factor: number }>}
 */
export function splitEvents(annuals) {
  /** @type {Map<string, { after: string, filed: string, factor: number, rows: number }>} */
  const byFiling = new Map();
  const scan = (rows, invert, into) => {
    for (const row of rows ?? []) {
      const versions = [...(row.versions ?? [])].sort((a, b) => a.filed.localeCompare(b.filed));
      for (let k = 1; k < versions.length; k++) {
        const prev = versions[k - 1];
        const cur = versions[k];
        if (!(Math.abs(prev.val) > 0) || !(Math.abs(cur.val) > 0) || !prev.filed || !cur.filed) continue;
        const raw = invert ? prev.val / cur.val : cur.val / prev.val;
        const factor = niceRatio(raw);
        if (factor == null) continue;
        const key = `${cur.filed}:${factor}`;
        const seen = into.get(key);
        if (!seen) into.set(key, { after: prev.filed, filed: cur.filed, factor, rows: 1 });
        else {
          seen.rows += 1;
          if (prev.filed > seen.after) seen.after = prev.filed;
        }
      }
    }
  };
  // Share counts are the clean signal. EPS also moves on ordinary
  // restatements, so an EPS-only split needs two fiscal years restated by the
  // same ratio in the same filing (a 10-K repeats two prior years), and is
  // used only where share counts show nothing at that filing (series that
  // start late, like GOOGL's).
  scan(annuals?.shares, false, byFiling);
  /** @type {typeof byFiling} */
  const fromEps = new Map();
  scan(annuals?.eps, true, fromEps);
  const sharesFilings = new Set([...byFiling.values()].map((e) => e.filed));
  for (const [key, e] of fromEps) {
    if (e.rows >= 2 && !sharesFilings.has(e.filed) && !byFiling.has(key)) byFiling.set(key, e);
  }
  return [...byFiling.values()]
    .map(({ after, filed, factor }) => ({ after, filed, factor }))
    .sort((a, b) => a.filed.localeCompare(b.filed));
}

/**
 * How many of today's shares one share filed on `filed` became.
 * @param {ReturnType<typeof splitEvents>} events
 * @param {string} filed
 */
export function splitFactorSince(events, filed) {
  let f = 1;
  for (const e of events) if (e.after >= filed) f *= e.factor;
  return f;
}

/** The version of a row known on `asOf`: value and filing date. */
function versionAsOf(row, asOf) {
  const known = (row.versions ?? []).filter((v) => v.filed && v.filed <= asOf);
  if (known.length > 0) return known[known.length - 1];
  return { filed: plusDays(row.end, 90), val: row.val };
}

/**
 * Point-in-time fundamentals for one name on a formation day: only filings
 * made before that day, at the values filed then, per-share figures restated
 * to today's split units so they compare with today's adjusted prices.
 * @param {any} annuals
 * @param {ReturnType<typeof splitEvents>} events
 * @param {string} day formation day
 * @param {number} price split-adjusted close on that day
 */
export function fundamentalsAt(annuals, events, day, price) {
  /** @type {{ ep: number | null, fcfYield: number | null, fcfMargin: number | null, accrual: number | null }} */
  const out = { ep: null, fcfYield: null, fcfMargin: null, accrual: null };
  if (!annuals || !(price > 0)) return out;
  const asOf = plusDays(day, -1);
  const pit = annualsAsOf(annuals, asOf);
  const fresh = (row) => row && daysBetween(row.end, day) <= ANNUAL_MAX_AGE_DAYS;
  const last = (rows) => (rows.length > 0 ? rows[rows.length - 1] : null);
  const byFy = (rows, fy) => rows.find((r) => r.fy === fy) ?? null;
  const perShareToday = (row) => {
    const v = versionAsOf(row, asOf);
    return v.val / splitFactorSince(events, v.filed);
  };
  const sharesToday = (row) => {
    const v = versionAsOf(row, asOf);
    return v.val * splitFactorSince(events, v.filed);
  };

  const epsRow = last(pit.eps);
  const eps = fresh(epsRow) ? perShareToday(epsRow) : null;
  if (eps != null && Number.isFinite(eps)) out.ep = eps / price;

  const cfoRow = last(pit.cfo);
  if (!fresh(cfoRow)) return out;
  const capexRow = byFy(pit.capex, cfoRow.fy);
  const fcf = capexRow ? cfoRow.val - Math.abs(capexRow.val) : null;
  const sharesRow = byFy(pit.shares, cfoRow.fy);
  if (fcf != null && sharesRow && sharesRow.val > 0) {
    out.fcfYield = fcf / sharesToday(sharesRow) / price;
  }
  const revRow = byFy(pit.revenue, cfoRow.fy);
  if (fcf != null && revRow && revRow.val > 0) out.fcfMargin = fcf / revRow.val;
  const epsSame = byFy(pit.eps, cfoRow.fy);
  if (epsSame && sharesRow && sharesRow.val > 0) {
    const income = perShareToday(epsSame) * sharesToday(sharesRow);
    const scale = Math.abs(cfoRow.val) + Math.abs(income);
    // Cash-backed earnings: operating cash flow above reported profit.
    if (scale > 0) out.accrual = (cfoRow.val - income) / scale;
  }
  return out;
}

/**
 * Percentile rank in [0, 1] of each value, higher is better; ties share the
 * mean rank. A single value ranks 0.5.
 * @param {number[]} values
 */
export function percentileRanks(values) {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];
  const order = values.map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]);
  const out = new Array(n);
  let k = 0;
  while (k < n) {
    let e = k;
    while (e + 1 < n && order[e + 1][0] === order[k][0]) e += 1;
    const r = (k + e) / 2 / (n - 1);
    for (let q = k; q <= e; q++) out[order[q][1]] = r;
    k = e + 1;
  }
  return out;
}

/**
 * Per-name scores for one composite in one market on one day.
 * @param {Array<Record<string, any>>} rows
 * @param {string} composite
 * @returns {Array<{ row: Record<string, any>, score: number }>}
 */
export function compositeScores(rows, composite) {
  const fin = (v) => typeof v === "number" && Number.isFinite(v);
  const parts = {
    momentum: (r) => (fin(r.mom) ? [r.mom] : null),
    lowvol: (r) => (fin(r.vol) ? [-r.vol] : null),
    value: (r) => (fin(r.ep) && fin(r.fcfYield) ? [r.ep, r.fcfYield] : null),
    quality: (r) => (fin(r.fcfMargin) && fin(r.accrual) ? [r.fcfMargin, r.accrual] : null),
  };
  /** @type {(r: Record<string, any>) => number[] | null} */
  const pick =
    composite === "blend"
      ? (r) => {
          const all = ["momentum", "quality", "value", "lowvol"].map((c) => parts[c](r));
          return all.every(Boolean) ? all.flat() : null;
        }
      : parts[composite];
  const usable = rows.map((row) => ({ row, x: pick(row) })).filter((u) => u.x);
  if (usable.length === 0) return [];
  const width = usable[0].x.length;
  const ranks = Array.from({ length: width }, (_, c) => percentileRanks(usable.map((u) => u.x[c])));
  // Blend: momentum, quality, value and low vol weigh a quarter each.
  const weights =
    composite === "blend" ? [0.25, 0.125, 0.125, 0.125, 0.125, 0.25] : Array(width).fill(1 / width);
  return usable.map((u, k) => ({
    row: u.row,
    score: ranks.reduce((a, rk, c) => a + rk[k] * weights[c], 0),
  }));
}

/**
 * The top `frac` of scored names (at least one).
 * @param {Array<{ row: Record<string, any>, score: number }>} scored
 */
export function topPicks(scored, frac) {
  const n = Math.max(1, Math.ceil(scored.length * frac));
  return [...scored].sort((a, b) => b.score - a.score || String(a.row.symbol).localeCompare(b.row.symbol)).slice(0, n);
}

/**
 * Cost of one holding period for a pick: half an HL round trip to buy if it
 * was not held last period, half to sell if it is not held next period.
 * @param {string} symbol
 * @param {boolean} heldBefore
 * @param {boolean} heldAfter
 */
export function turnoverCost(symbol, heldBefore, heldAfter) {
  const half = roundTripCost(symbol) / 2;
  return (heldBefore ? 0 : half) + (heldAfter ? 0 : half);
}

/**
 * One name's formation rows: scores known on each formation day (nothing
 * after it), and its excess over the index to the next monthly and quarterly
 * formation day.
 * @param {string} symbol
 * @param {{ bars: any[], dividends?: any[] }} chart
 * @param {{ bars: any[], dividends?: any[] } | null} bench
 * @param {any} annuals SEC annuals (or null)
 * @param {string[]} calendar formation days, sorted
 */
export function formationRows(symbol, chart, bench, annuals, calendar) {
  const bars = chart.bars ?? [];
  const dividends = chart.dividends ?? [];
  const events = annuals ? splitEvents(annuals) : [];
  const group = benchmarkFor(symbol);
  const idx = calendar.map((day) => {
    const i = barIndexOnOrBefore(bars, day);
    return i >= 0 && daysBetween(bars[i][0], day) <= STALE_DAYS ? i : -1;
  });
  const excess = (i, j) => {
    if (i < 0 || j <= i) return null;
    const ret = totalReturn(bars, dividends, i, j);
    const ix = benchmarkReturn(bench, bars[i][0], bars[j][0]);
    return ret == null || ix == null ? null : ret - ix;
  };
  /** @type {Array<Record<string, any>>} */
  const out = [];
  for (let k = 0; k < calendar.length; k++) {
    const i = idx[k];
    if (i < LOOKBACK - 1) continue;
    const day = calendar[k];
    const f = fundamentalsAt(annuals, events, day, bars[i][4]);
    out.push({
      symbol,
      group,
      k,
      day,
      mom: momentum121(bars, dividends, i),
      vol: trailingVol(bars, i),
      ...f,
      fwd: {
        monthly: k + 1 < calendar.length ? excess(i, idx[k + 1]) : null,
        quarterly: k + 3 < calendar.length ? excess(i, idx[k + 3]) : null,
      },
    });
  }
  return out;
}

/**
 * Pick samples and the ordinary-day baseline for one composite, cut and
 * rebalance, from every name's formation rows.
 * @param {Map<number, Array<Record<string, any>>>} byDay formation index -> rows
 * @param {string[]} calendar
 * @param {string} composite
 * @param {number} frac
 * @param {number} every 1 (monthly) or 3 (quarterly)
 * @param {"monthly" | "quarterly"} freq
 * @param {number} [minRankable]
 * @param {number} [phase] quarterly only: 0 forms in Mar/Jun/Sep/Dec, 1 in Jan/Apr/Jul/Oct, 2 in Feb/May/Aug/Nov
 */
export function compositeSamples(byDay, calendar, composite, frac, every, freq, minRankable, phase = 0) {
  const min = minRankable ?? MIN_RANKABLE[composite] ?? 20;
  const days = [];
  for (let k = 0; k < calendar.length; k++) {
    const m = Number(calendar[k].slice(5, 7));
    if (every === 1 || m % 3 === phase) days.push(k);
  }
  /** @type {Array<{ k: number, picks: Array<Record<string, any>>, rankable: Array<Record<string, any>> }>} */
  const formations = [];
  for (const k of days) {
    const rows = byDay.get(k) ?? [];
    /** @type {Map<string, Array<Record<string, any>>>} */
    const groups = new Map();
    for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
    const picks = [];
    const rankable = [];
    for (const list of groups.values()) {
      const scored = compositeScores(list, composite);
      if (scored.length < min) continue;
      rankable.push(...scored.map((s) => s.row));
      picks.push(...topPicks(scored, frac).map((s) => s.row));
    }
    formations.push({ k, picks, rankable });
  }
  /** @type {Array<{ cohort: string, x: number, cost: number }>} */
  const samples = [];
  /** @type {Array<{ cohort: string, x: number }>} */
  const anyDay = [];
  let entries = 0;
  for (let q = 0; q < formations.length; q++) {
    const { k, picks, rankable } = formations[q];
    const cohort = quarterOf(calendar[k]);
    const before = new Set((formations[q - 1]?.picks ?? []).map((r) => r.symbol));
    const after = new Set((formations[q + 1]?.picks ?? []).map((r) => r.symbol));
    for (const r of rankable) {
      const x = r.fwd[freq];
      if (x != null) anyDay.push({ cohort, x });
    }
    for (const r of picks) {
      const x = r.fwd[freq];
      if (x == null) continue;
      const held = before.has(r.symbol);
      if (!held) entries += 1;
      samples.push({ cohort, x, cost: turnoverCost(r.symbol, held, after.has(r.symbol)) });
    }
  }
  return { samples, anyDay, entries, formations: formations.filter((f) => f.picks.length > 0).length };
}

/**
 * Evidence for one composite variant: the daily-divergence test, with the
 * edge over the ordinary day named `edge`.
 * @param {ReturnType<typeof compositeSamples>} s
 */
export function compositeEvidence(s) {
  const ev = divergenceEvidence(s.samples, s.anyDay, "above");
  const { mean, direction, ...rest } = ev;
  const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);
  return {
    open: rest.open,
    n: rest.n,
    cohorts: rest.cohorts,
    from: rest.from,
    edge: mean,
    t: rest.t,
    early: rest.early,
    late: rest.late,
    excess: rest.excess,
    net: rest.net,
    anyDay: rest.anyDay,
    /** Share of pick samples that were new buys (turnover per period). */
    turnover: s.samples.length > 0 ? r4(s.entries / s.samples.length) : null,
    formations: s.formations,
  };
}

function loadAnnuals(symbol) {
  const doc = readJson(join(secDir, `${symbol.replace(/[^A-Z0-9._-]/gi, "_")}.json`));
  return doc?.annuals ?? null;
}

function splitCheck(symbols, calendar) {
  for (const symbol of symbols) {
    const annuals = loadAnnuals(symbol);
    const chart = readJson(join(barsDir, `${symbol.replace(/[^A-Z0-9._-]/gi, "_")}.json`));
    if (!annuals || !chart?.bars?.length) {
      console.log(`${symbol}: no annuals or bars`);
      continue;
    }
    const events = splitEvents(annuals);
    console.log(`${symbol} splits: ${events.map((e) => `${e.factor}x between ${e.after} and ${e.filed}`).join("; ") || "none"}`);
    for (const day of calendar.filter((d) => /-12-/.test(d))) {
      const i = barIndexOnOrBefore(chart.bars, day);
      if (i < 0) continue;
      const f = fundamentalsAt(annuals, events, day, chart.bars[i][4]);
      const pct = (v) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);
      console.log(`  ${day} px ${chart.bars[i][4].toFixed(2)} E/P ${pct(f.ep)} FCF/P ${pct(f.fcfYield)} margin ${pct(f.fcfMargin)} accrual ${f.accrual?.toFixed(2) ?? "-"}`);
    }
  }
}

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.slice(8)) : 0;
  const splitsArg = process.argv.find((a) => a.startsWith("--splits="));
  const spy = readJson(join(barsDir, "SPY.json"));
  if (!spy?.bars?.length) throw new Error("SPY bars missing from the brief cache");
  const calendar = monthEndDays(spy.bars);
  if (splitsArg) {
    splitCheck(splitsArg.slice(9).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean), calendar);
    return 0;
  }
  const files = existsSync(barsDir)
    ? readdirSync(barsDir).filter((n) => n.endsWith(".json") && n !== "tickers.json")
    : [];
  const picked =
    limit > 0
      ? files.filter((_, i) => i % Math.max(1, Math.floor(files.length / limit)) === 0).slice(0, limit)
      : files;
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
  /** @type {Map<number, Array<Record<string, any>>>} */
  const byDay = new Map();
  let names = 0;
  let withAnnuals = 0;
  for (const name of picked) {
    const doc = readJson(join(barsDir, name));
    if (!doc?.bars?.length || doc.extra === true) continue;
    const symbol = String(doc.symbol ?? name.replace(/\.json$/i, "")).toUpperCase();
    if (BENCHMARKS.includes(symbol)) continue;
    const bench = benchFor(symbol);
    if (!bench) continue;
    const annuals = benchmarkFor(symbol) === "SPY" ? loadAnnuals(symbol) : null;
    names += 1;
    if (annuals) withAnnuals += 1;
    for (const row of formationRows(symbol, doc, bench, annuals, calendar)) {
      const list = byDay.get(row.k) ?? [];
      list.push(row);
      byDay.set(row.k, list);
    }
  }
  /** @type {Record<string, any>} */
  const composites = {};
  for (const composite of COMPOSITES) {
    for (const [cut, frac] of Object.entries(CUTS)) {
      for (const [freq, every] of Object.entries(REBALANCES)) {
        const s = compositeSamples(byDay, calendar, composite, frac, every, /** @type {any} */ (freq));
        const ev = { composite, cut, rebalance: freq, ...compositeEvidence(s) };
        if (freq === "quarterly") {
          // The same test formed in the other two months of each quarter: an
          // edge that is real should not depend on which month you trade in.
          // Reported only; `open` is the Mar/Jun/Sep/Dec result.
          ev.phases = PHASES.map((months, phase) => {
            const p = compositeEvidence(
              compositeSamples(byDay, calendar, composite, frac, every, "quarterly", undefined, phase),
            );
            return { months, open: p.open, edge: p.edge, t: p.t, net: p.net };
          });
        }
        composites[`${composite}/${cut}/${freq}`] = ev;
      }
    }
  }
  const variants = Object.keys(composites).length;
  const doc = {
    asOf: new Date().toISOString(),
    names,
    withAnnuals,
    missingBenchmarks: BENCHMARKS.filter((c) => benches.has(c) && !benches.get(c)),
    method:
      "Ranked within each market's index group on SPY month-end sessions, using only bars to that day and SEC annuals filed before it (per-share figures restated to today's split units). " +
      "Sample: a pick's total return to the next formation day minus its index fund. edge: mean over quarterly cohorts of sample minus the same quarter's ordinary day (every rankable name of that composite). " +
      "net: excess over the index minus costs. open: t >= 2 on the edge, early and late halves both positive, and net > 0.",
    costs: "Half an HL round trip (1.5% US/EU, 1% UK) on entering the pick and half on leaving it; no dealing commission or platform fee.",
    definitions: Object.fromEntries(
      Object.entries({
        momentum: "12-1 month total return",
        quality: "free-cash-flow margin and cash-backed earnings (low accruals), US names with SEC annuals",
        value: "earnings yield and free-cash-flow yield, US names with SEC annuals",
        lowvol: "lowest daily volatility over the past year",
        blend: "equal weight of the four, on names that have all four",
      }),
    ),
    results: composites,
    anyOpen: Object.values(composites).some((c) => c.open),
    caveats: [
      "Today's universe (today's index members plus a curated overlay) leaves out companies that failed or were delisted and includes names that rose into the indexes, which flatters every composite; momentum most, because yesterday's winners that later collapsed are missing and today's members got there by rising.",
      `${variants} variants were tried, each at t >= 2; a single open variant is plausibly chance. For quarterly variants, phases shows the same test formed in the other months of the quarter.`,
      "Costs leave out HL's per-trade dealing commission; a top decile is about 120 names and turns over a quarter to a half of them each period.",
      "Quality and value cover only US names whose SEC annuals carry the needed lines (capex, revenue, share counts); quality starts in 2019, when most revenue lines begin.",
      "Non-US, non-UK names are measured against STOXX Europe 600 in their own currency.",
    ],
  };
  writeFileSync(outPath, `${JSON.stringify(doc, null, 1)}\n`);
  const pct = (v) => (v == null ? "-" : `${(v * 100).toFixed(2)}%`);
  for (const [key, ev] of Object.entries(composites)) {
    console.log(
      `${key}: ${ev.open ? "OPEN" : "closed"} edge ${pct(ev.edge)} t ${ev.t ?? "-"} early ${pct(ev.early)} late ${pct(ev.late)} ` +
        `excess ${pct(ev.excess)} net ${pct(ev.net)} anyDay ${pct(ev.anyDay)} n ${ev.n} quarters ${ev.cohorts} from ${ev.from} turnover ${ev.turnover ?? "-"}` +
        (ev.phases ? ` phases t ${ev.phases.map((p) => p.t ?? "-").join("/")}` : ""),
    );
  }
  const passed = Object.entries(composites).filter(([, ev]) => ev.open).map(([k]) => k);
  console.log(`names ${names} (SEC annuals ${withAnnuals}), composites backed by history: ${passed.length ? passed.join(", ") : "none"}`);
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
