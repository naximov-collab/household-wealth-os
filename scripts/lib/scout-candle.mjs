/**
 * Pure packing for the weekly-candle scan. No I/O.
 * The interesting reads (and every holding) are what Scout shows.
 * Quiet names outside the book are left off so the column stays small.
 */

import { D1_SQL_MAX_BYTES } from "./scout-brief-measure.mjs";

const KIND_WIRE = {
  turned: "t",
  rebound: "r",
  above: "a",
  bounce: "e",
  quiet: "q",
  stretched: "s",
  broken: "b",
  divergence: "d",
  flag: "f",
  distribution: "x",
};

const SHOWN = new Set(["t", "r", "s", "b", "d", "f"]);
const CONSTRUCTIVE = new Set(["t", "r", "d", "f"]);

/**
 * @param {string[]} argv
 */
export function parseCandleArgs(argv) {
  const out = { silent: false, plain: false, skipPublish: false, local: false, limit: 0 };
  for (const a of argv) {
    if (a === "--silent") out.silent = true;
    else if (a === "--plain") out.plain = true;
    else if (a === "--skip-publish") out.skipPublish = true;
    else if (a === "--local") out.local = true;
    else if (a.startsWith("--limit=")) {
      const n = Number(a.slice("--limit=".length));
      if (Number.isFinite(n) && n > 0) out.limit = Math.floor(n);
    }
  }
  return out;
}

function roundOrNull(value, digits) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/**
 * One short tuple: symbol, kind letter, RSI, 8-week fraction, fraction under the high, above 40-week,
 * rank score, signal mask (1 divergence, 2 flag, 3 both).
 * @param {string} symbol
 * @param {{ kind?: string, weeklyRsi?: number | null, eightWeekReturn?: number | null, belowHigh3y?: number | null, above40w?: boolean | null, signalScore?: number | null, signals?: string[] }} read
 */
export function compactCandleRow(symbol, read) {
  const sym = String(symbol ?? "").trim().toUpperCase();
  const kind = KIND_WIRE[read?.kind ?? ""];
  if (!sym || !kind) return null;
  const above = read.above40w == null ? null : read.above40w ? 1 : 0;
  const listed = Array.isArray(read.signals) ? read.signals : [];
  let mask = 0;
  if (listed.includes("divergence") || read.kind === "divergence") mask += 1;
  if (listed.includes("flag") || read.kind === "flag") mask += 2;
  return [
    sym,
    kind,
    roundOrNull(read.weeklyRsi, 0),
    roundOrNull(read.eightWeekReturn, 3),
    roundOrNull(read.belowHigh3y, 3),
    above,
    roundOrNull(read.signalScore, 3),
    mask,
    // Weeks of history for a recent listing (under 40); 0 for a full read.
    Number.isFinite(read.weeks) && read.weeks < 40 ? read.weeks : 0,
  ];
}

/**
 * Holdings always stay. Turning up, rebounding, stretched, and broken stay.
 * Other names stay only while the statement fits.
 * @param {unknown[][]} rows
 * @param {string[]} heldSymbols
 */
export function chooseCandleRows(rows, heldSymbols) {
  const held = new Set((heldSymbols ?? []).map((s) => String(s).trim().toUpperCase()).filter(Boolean));
  /** @type {unknown[][]} */
  const must = [];
  /** @type {unknown[][]} */
  const rest = [];
  const seen = new Set();
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== "string") continue;
    const symbol = row[0].toUpperCase();
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    if (held.has(symbol) || SHOWN.has(row[1])) must.push(row);
    else rest.push(row);
  }
  return { must, rest };
}

/**
 * @param {unknown} payload
 */
export function sqlUpdateCandle(payload) {
  const json = JSON.stringify(payload);
  const escaped = json.replaceAll("'", "''");
  const sql = "UPDATE scout_tape_scores SET candle = '" + escaped + "' WHERE id = 1;\n";
  if (Buffer.byteLength(sql) > D1_SQL_MAX_BYTES) return null;
  return sql;
}

/**
 * @param {{ asOf: string, scanned: number, rows: unknown[][], heldSymbols?: string[] }} doc
 */
function rowScore(row) {
  const n = typeof row[6] === "number" ? row[6] : 0;
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {unknown[][]} rows
 * @param {string} asOf
 * @param {number} scanned
 */
/**
 * The weekly-verdict backtest, small enough to ride in the scan column:
 * kind → [open 0/1, cases, mean 26-week excess vs index, t, quarters, first quarter].
 * Null when there is no evidence file or it is over 8 days old.
 * @param {{ asOf?: string, kinds?: Record<string, any> } | null} doc
 * @param {number} [nowMs]
 */
export function compactEvidence(doc, nowMs = Date.now()) {
  const at = Date.parse(String(doc?.asOf ?? ""));
  if (!Number.isFinite(at) || nowMs - at > 8 * 86_400_000 || !doc?.kinds) return null;
  /** @type {Record<string, unknown[]>} */
  const out = {};
  for (const [kind, ev] of Object.entries(doc.kinds)) {
    if (!KIND_WIRE[kind] || !ev || typeof ev !== "object") continue;
    out[kind] = [
      ev.open ? 1 : 0,
      Number.isFinite(ev.n) ? ev.n : 0,
      roundOrNull(ev.mean, 4),
      roundOrNull(ev.t, 2),
      Number.isFinite(ev.cohorts) ? ev.cohorts : 0,
      typeof ev.from === "string" ? ev.from.slice(0, 7) : null,
    ];
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * One daily RSI divergence: symbol, side (u bullish, d bearish), sessions since it fired,
 * first and second RSI swing, first and second price swing, their days, Technical-lens rank.
 * @param {string} symbol
 * @param {{ side: string, sessionsAgo: number, first: { day: string, rsi: number, price: number }, second: { day: string, rsi: number, price: number } }} read
 * @param {number} score
 */
export function compactDivergenceRow(symbol, read, score) {
  const sym = String(symbol ?? "").trim().toUpperCase();
  if (!sym || !read || (read.side !== "bullish" && read.side !== "bearish")) return null;
  return [
    sym,
    read.side === "bullish" ? "u" : "d",
    read.sessionsAgo,
    roundOrNull(read.first.rsi, 0),
    roundOrNull(read.second.rsi, 0),
    roundOrNull(read.first.price, 2),
    roundOrNull(read.second.price, 2),
    read.first.day,
    read.second.day,
    roundOrNull(score, 3),
  ];
}

/**
 * The daily-divergence backtest for the column: u / d →
 * [open, cases, edge over an ordinary day, t, quarters, first quarter, excess over the index, after costs, ordinary day].
 * Null when missing or over 8 days old.
 * @param {{ asOf?: string, daily?: Record<string, any> } | null} doc
 * @param {number} [nowMs]
 */
export function compactDailyEvidence(doc, nowMs = Date.now()) {
  const at = Date.parse(String(doc?.asOf ?? ""));
  if (!Number.isFinite(at) || nowMs - at > 8 * 86_400_000 || !doc?.daily) return null;
  /** @type {Record<string, unknown[]>} */
  const out = {};
  for (const [side, wire] of [["bullish", "u"], ["bearish", "d"]]) {
    const ev = doc.daily[side];
    if (!ev || typeof ev !== "object") continue;
    out[wire] = [
      ev.open ? 1 : 0,
      Number.isFinite(ev.n) ? ev.n : 0,
      roundOrNull(ev.mean, 4),
      roundOrNull(ev.t, 2),
      Number.isFinite(ev.cohorts) ? ev.cohorts : 0,
      typeof ev.from === "string" ? ev.from.slice(0, 7) : null,
      roundOrNull(ev.excess, 4),
      roundOrNull(ev.net, 4),
      roundOrNull(ev.anyDay, 4),
    ];
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * The market scanner for the column (rk): today's ranking for the top 30 and
 * every held share, the list's backtest, the conviction table and the
 * momentum-faded exit's evidence. Null when either file is missing or over 8
 * days old.
 * - d: ranking day, n: ranked pool size
 * - ev: [proven, edge/qtr vs the average share, median, quarters beating it, quarters, holdout edge, net/qtr vs the market]
 * - cv: situation -> [score, expected gain/qtr after costs, big-win share, loss share, cases, fell-30%+ share]
 * - xr: [mean vs peers over a quarter, t, cases, open] for "rank falls to the bottom 30%"
 * - r: [symbol, rank, 12-1 momentum, 3-month return, volatility, off 52-week high, situation | null]
 * @param {any} today scout-scanner-today.json
 * @param {any} evidence scout-scanner-evidence.json
 * @param {string[]} heldSymbols
 */
export function compactScannerRank(today, evidence, heldSymbols, nowMs = Date.now()) {
  const fresh = (iso) => {
    const at = Date.parse(String(iso ?? ""));
    return Number.isFinite(at) && nowMs - at <= 8 * 86_400_000;
  };
  if (!today?.rows?.length || !fresh(`${today.asOf}T00:00:00Z`) || !fresh(evidence?.asOf)) return null;
  const held = new Set((heldSymbols ?? []).map((s) => String(s).trim().toUpperCase()));
  const rows = today.rows
    .filter((r) => r.rank <= 30 || held.has(String(r.symbol).toUpperCase()))
    .map((r) => [r.symbol, r.rank, roundOrNull(r.mom, 3), roundOrNull(r.r3, 3), roundOrNull(r.vol, 3), roundOrNull(r.offHigh, 3), r.situation ?? null]);
  const list = evidence.list ?? {};
  /** @type {Record<string, unknown[]>} */
  const cv = {};
  for (const [key, v] of Object.entries(evidence.conviction?.buy?.table ?? {})) {
    cv[key] = [v.score, roundOrNull(v.expected, 4), roundOrNull(v.bigWin, 3), roundOrNull(v.loss, 3), v.cases, roundOrNull(v.crash, 3)];
  }
  const xr = evidence.exits?.rank;
  return {
    d: today.asOf,
    n: today.pool,
    ev: [
      list.open ? 1 : 0,
      roundOrNull(list.edge, 4),
      roundOrNull(list.medianEdge, 4),
      list.edgeWins ?? null,
      list.quarters ?? null,
      roundOrNull(list.holdoutEdge, 4),
      roundOrNull(list.net, 4),
    ],
    cv,
    xr: xr ? [roundOrNull(xr.mean, 4), roundOrNull(xr.t, 2), xr.n ?? 0, xr.open ? 1 : 0] : null,
    r: rows,
  };
}

/**
 * Daily-signal evidence for the column (dse): id → [open, cases, edge, t,
 * quarters, first quarter, excess, after costs, ordinary day]. Null when
 * missing or over 8 days old.
 * @param {{ asOf?: string, dailySignals?: { signals?: Record<string, any> } } | null} doc
 * @param {number} [nowMs]
 */
export function compactDailySignalEvidence(doc, nowMs = Date.now()) {
  const at = Date.parse(String(doc?.asOf ?? ""));
  const signals = doc?.dailySignals?.signals;
  if (!Number.isFinite(at) || nowMs - at > 8 * 86_400_000 || !signals || typeof signals !== "object") return null;
  /** @type {Record<string, unknown[]>} */
  const out = {};
  for (const [id, ev] of Object.entries(signals)) {
    if (!/^[a-z0-9-]{3,32}$/.test(id) || !ev || typeof ev !== "object") continue;
    out[id] = [
      ev.open ? 1 : 0,
      Number.isFinite(ev.n) ? ev.n : 0,
      roundOrNull(ev.mean, 4),
      roundOrNull(ev.t, 2),
      Number.isFinite(ev.cohorts) ? ev.cohorts : 0,
      typeof ev.from === "string" ? ev.from.slice(0, 7) : null,
      roundOrNull(ev.excess, 4),
      roundOrNull(ev.net, 4),
      roundOrNull(ev.anyDay, 4),
    ];
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * The swing-trim backtest for the column: r = rule → [open, cases, mean gain, t, quarters, first quarter, win rate];
 * h = held symbol → rule → [cases, mean gain, win rate]. Null when missing or over 8 days old.
 * @param {{ asOf?: string, rules?: Record<string, any>, byName?: Record<string, Record<string, unknown[]>> } | null} doc
 * @param {string[]} heldSymbols
 * @param {number} [nowMs]
 */
export function compactSwingEvidence(doc, heldSymbols, nowMs = Date.now()) {
  const at = Date.parse(String(doc?.asOf ?? ""));
  if (!Number.isFinite(at) || nowMs - at > 8 * 86_400_000 || !doc?.rules) return null;
  /** @type {Record<string, unknown[]>} */
  const r = {};
  for (const [key, ev] of Object.entries(doc.rules)) {
    if (!/^\d+\/\d+\/\d+$/.test(key) || !ev || typeof ev !== "object") continue;
    r[key] = [
      ev.open ? 1 : 0,
      Number.isFinite(ev.n) ? ev.n : 0,
      roundOrNull(ev.mean, 4),
      roundOrNull(ev.t, 2),
      Number.isFinite(ev.cohorts) ? ev.cohorts : 0,
      typeof ev.from === "string" ? ev.from.slice(0, 7) : null,
      roundOrNull(ev.win, 3),
    ];
  }
  /** @type {Record<string, Record<string, unknown[]>>} */
  const h = {};
  for (const raw of heldSymbols ?? []) {
    const sym = String(raw).trim().toUpperCase();
    const per = doc.byName?.[sym];
    if (per && typeof per === "object") h[sym] = per;
  }
  return Object.keys(r).length > 0 ? { r, h } : null;
}

function fitRows(rows, asOf, scanned, ev, daily) {
  const payload = ev ? { asOf, scanned, rows, ev } : { asOf, scanned, rows };
  if (daily?.rows?.length) payload.dv = daily.rows;
  if (daily?.evidence) payload.dve = daily.evidence;
  if (daily?.swing) payload.sw = daily.swing;
  if (daily?.signals) payload.dse = daily.signals;
  if (daily?.lab) payload.lab = daily.lab;
  if (daily?.rank) payload.rk = daily.rank;
  if (daily?.coins) payload.cl = daily.coins;
  const sql = sqlUpdateCandle(payload);
  return sql ? { payload, sql } : null;
}

export function packCandle(doc) {
  const chosen = chooseCandleRows(doc.rows, doc.heldSymbols ?? []);
  const held = new Set((doc.heldSymbols ?? []).map((s) => String(s).trim().toUpperCase()).filter(Boolean));
  const ev = doc.evidence ?? null;
  const daily = doc.daily ?? null;
  /** @param {unknown[][]} list */
  const fit = (list) => fitRows(list, doc.asOf, doc.scanned, ev, daily);
  /** @type {unknown[][]} */
  const rows = chosen.must;
  const fitted = fit(rows);
  if (fitted) return fitted;
  const priority = rows.filter((row) => held.has(String(row[0])) || CONSTRUCTIVE.has(row[1]));
  const caution = rows.filter((row) => !held.has(String(row[0])) && (row[1] === "s" || row[1] === "b"));
  const withCaution = fit(priority.concat(caution.slice(0, 40)));
  if (withCaution) return withCaution;
  const keptHeld = priority.filter((row) => held.has(String(row[0])));
  const ranked = priority
    .filter((row) => !held.has(String(row[0])))
    .sort((a, b) => rowScore(b) - rowScore(a) || String(a[0]).localeCompare(String(b[0])));
  let lo = 0;
  let hi = ranked.length;
  let best = fit(keptHeld);
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const attempt = fit(keptHeld.concat(ranked.slice(0, mid)));
    if (attempt) {
      best = attempt;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best ?? { payload: { asOf: doc.asOf, scanned: doc.scanned, rows: keptHeld }, sql: null };
}

/** An extra (non-universe) cache file is fresh for 20 hours by default; coins trade every day. */
export function extraCacheFresh(doc, nowMs = Date.now(), maxAgeMs = 20 * 3600_000) {
  const at = Date.parse(String(doc?.fetchedAt ?? ""));
  return Number.isFinite(at) && nowMs - at < maxAgeMs && Array.isArray(doc?.bars) && doc.bars.length >= 40;
}
