/**
 * Read-only Scout / market views for the local AI access server
 * (scripts/wealth-mcp.mjs): the Ideas data the site serves (weekly candle scan,
 * retirement brief, nightly tape scores), the daily price tape, alerts, and the
 * reference files the site ships. Pure helpers: they decode the compact stored
 * keys into plain names; nothing is recalculated and nothing is written.
 */

/** Scout's one-row table: the nightly overlay, the brief and the weekly scan. */
export const SCOUT_SQL =
  "SELECT as_of, session_day, updated_at, payload, brief, candle FROM scout_tape_scores WHERE id = 1";

/** Server-side lists for debugging and review (tickers, rules and alert text only). */
export const REGISTRY_SQL = {
  symbols: "SELECT symbol, source, updated_at FROM symbols ORDER BY source, symbol",
  alertRules: "SELECT id, symbol, kind, threshold, enabled, updated_at FROM alert_rules ORDER BY symbol",
  alerts: "SELECT symbol, kind, message, fired_at, read_at FROM alerts ORDER BY fired_at DESC LIMIT 100",
  brokenNotified: "SELECT symbol, as_of, fired_at FROM scout_broken_notified ORDER BY fired_at DESC",
  tapeCoverage:
    "SELECT symbol, currency, updated_at, length(series) AS bytes FROM bars ORDER BY updated_at DESC",
};

/** A Yahoo-style ticker, strict enough to place in a fixed statement safely. */
export function cleanSymbol(raw) {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9^][A-Z0-9.^=_-]{0,23}$/.test(s)) {
    throw new Error("Give a ticker such as TSLA, OCDO.L or BTC-GBP.");
  }
  return s;
}

/** Fixed statements for one ticker; the ticker is validated by cleanSymbol first. */
export function symbolSql(symbol) {
  const s = cleanSymbol(symbol);
  return {
    registry: `SELECT symbol, source, updated_at FROM symbols WHERE symbol = '${s}'`,
    bars: `SELECT series, currency, updated_at FROM bars WHERE symbol = '${s}'`,
    instrument: `SELECT name, exchange, currency, quote_type, sector, updated_at FROM instruments WHERE symbol = '${s}'`,
    alertRules: `SELECT id, kind, threshold, enabled, updated_at FROM alert_rules WHERE symbol = '${s}'`,
    alerts: `SELECT kind, message, fired_at, read_at FROM alerts WHERE symbol = '${s}' ORDER BY fired_at DESC LIMIT 50`,
  };
}

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const CANDLE_KINDS = {
  t: "turned",
  r: "rebound",
  a: "above",
  e: "bounce",
  q: "quiet",
  s: "stretched",
  b: "broken",
  d: "divergence",
  f: "flag",
  x: "distribution",
};
const CANDLE_MEANING = {
  turned: "add: turning up off a low, not at a multi-year high",
  rebound: "add: rebounding",
  divergence: "add: two-swing RSI divergence",
  flag: "add: a rise paused in a tight flag",
  stretched: "wait: stretched far above the trend",
  distribution: "exit: distribution near a peak",
  broken: "exit: the weekly trend is broken",
  above: "hold: above the long trend",
  bounce: "hold: bounce inside a downtrend",
  quiet: "hold: nothing notable",
};

/** Weekly candle scan rows: [symbol, kind, rsi, r8, belowHigh, above40w, score, mask]. */
export function decodeCandle(raw, names = new Map(), held = new Set()) {
  const doc = parse(raw);
  if (!doc || !Array.isArray(doc.rows)) return null;
  const rows = doc.rows.map((r) => {
    const kind = CANDLE_KINDS[r[1]] ?? String(r[1]);
    const mask = Number(r[7]) || 0;
    return {
      symbol: r[0],
      name: names.get(r[0]) ?? null,
      held: held.has(r[0]),
      kind,
      meaning: CANDLE_MEANING[kind] ?? null,
      weeklyRsi: r[2] ?? null,
      eightWeekReturn: r[3] ?? null,
      belowHigh3y: r[4] ?? null,
      above40Week: r[5] === 1 ? true : r[5] === 0 ? false : null,
      rankScore: r[6] ?? null,
      signals: [mask & 1 ? "divergence" : null, mask & 2 ? "flag" : null].filter(Boolean),
    };
  });
  return { asOf: doc.asOf ?? null, scanned: doc.scanned ?? null, rows };
}

const BRIEF_ROLES = { b: "build", r: "rich", x: "broken", n: "none" };
const BRIEF_BANDS = { c: "cheap", t: "typical", r: "rich" };

function briefRow(row, names) {
  const symbol = String(row.symbol ?? row.s ?? "").toUpperCase();
  const sleeve = row.sleeve ?? row.sl;
  return {
    symbol,
    name: names.get(symbol) ?? null,
    role: BRIEF_ROLES[row.role] ?? row.role ?? "none",
    sleeve: sleeve === "i" ? "income" : sleeve === "g" ? "growth" : (sleeve ?? null),
    dividendYield: row.yield ?? row.y ?? null,
    dividendYears: row.years ?? row.yrs ?? null,
    payoutCover: row.payout ?? row.cov ?? null,
    valuationBand: BRIEF_BANDS[row.band] ?? row.band ?? null,
    price: row.price ?? row.px ?? null,
    cheapPrice: row.cheapPrice ?? row.cheap ?? null,
    volatility: row.vol ?? null,
    trendUp: row.trendUp ?? (row.trend === 1 ? true : row.trend === 0 ? false : null),
    stretched: row.stretched === true || row.stretch === 1,
    nearHigh: row.nearHigh === true || row.high === 1,
    why: row.why ?? null,
  };
}

/** Retirement brief: gates, income / growth picks and every held line. */
export function decodeBrief(raw, names = new Map()) {
  const doc = parse(raw);
  if (!doc) return null;
  const g = doc.gates ?? {};
  const list = (v) => (Array.isArray(v) ? v.map((r) => briefRow(r, names)) : []);
  return {
    asOf: doc.asOf ?? null,
    gates: {
      income: g.income === true || g.i === true,
      growth: g.growth === true || g.g === true,
      rebuy: g.rebuy === true || g.r === true,
      exit: g.exit === true || g.x === true,
    },
    income: list(doc.income),
    growth: list(doc.growth),
    held: list(doc.held),
    incomeNote: doc.incomeNote ?? null,
    growthNote: doc.growthNote ?? null,
  };
}

/** Nightly tape scores per ticker, with plain key names, best tape score first. */
export function decodeOverlay(raw, names = new Map()) {
  const doc = parse(raw);
  const items = doc?.items && typeof doc.items === "object" ? doc.items : {};
  const rows = Object.entries(items).map(([symbol, r]) => ({
    symbol,
    name: names.get(symbol) ?? null,
    rsi: r.rsi ?? r.r ?? null,
    drawdownFromHigh: r.drawdownFromHigh ?? r.d ?? null,
    momentum6m: r.momentum ?? r.m ?? null,
    lastClose: r.lastClose ?? r.c ?? null,
    tapeScore: r.signalScore ?? r.s ?? null,
    closeInTopOfRange: r.rangePosition ?? r.p ?? null,
    volumeVsMedian: r.volumeVsMedian ?? r.x ?? null,
    tightRange: r.tightRange ?? r.t ?? null,
    insiderBuy:
      (r.form4FileDate ?? r.f)
        ? { filed: r.form4FileDate ?? r.f, buyers: r.form4BuyerCount ?? r.b, purchases: r.form4PurchaseCount ?? r.q }
        : null,
  }));
  rows.sort((a, b) => (b.tapeScore ?? -1) - (a.tapeScore ?? -1) || a.symbol.localeCompare(b.symbol));
  return { asOf: doc?.asOf ?? null, sessionDay: doc?.sessionDay ?? null, rows };
}

/** Universe seed → ticker name and index membership. */
export function seedIndex(seed) {
  const byName = new Map();
  const bySymbol = new Map();
  for (const r of Array.isArray(seed) ? seed : []) {
    if (!r?.symbol) continue;
    byName.set(r.symbol, r.name ?? null);
    bySymbol.set(r.symbol, r);
  }
  return { names: byName, bySymbol };
}

/** Daily tape for one ticker: the last `days` sessions as readable rows. */
export function decodeBars(seriesRaw, days = 60) {
  const bars = parse(seriesRaw);
  if (!Array.isArray(bars)) return [];
  const n = Math.max(1, Math.min(400, Math.floor(Number(days) || 60)));
  const r = (v) => (typeof v === "number" ? Math.round(v * 10_000) / 10_000 : null);
  return bars.slice(-n).map((b) => ({ day: b[0], open: r(b[1]), high: r(b[2]), low: r(b[3]), close: r(b[4]), volume: b[5] ?? null }));
}

/** Reference files the site ships with Scout (packages/api/data). */
export const REFERENCE_FILES = {
  universe: "scout-universe-seed.json",
  curated: "scout-universe-curated.json",
  fundamentals: "fundamentals-us.json",
  smartMoney: "smart-money.json",
  insiders: "insiders-us.json",
  events: "market-events.json",
  fundValuations: "fund-val-history.json",
};

/** One page of a JSON value as text, optionally only the parts that mention a ticker. */
export function pageJson(value, { symbol, offset = 0, cap = 40_000 } = {}) {
  let v = value;
  if (symbol) {
    const s = cleanSymbol(symbol);
    const hit = (x) => JSON.stringify(x).toUpperCase().includes(`"${s}"`);
    if (Array.isArray(v)) v = v.filter(hit);
    else if (v && typeof v === "object") {
      v = Object.fromEntries(
        Object.entries(v).map(([k, x]) => [
          k,
          Array.isArray(x)
            ? x.filter(hit)
            : x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length > 20
              ? Object.fromEntries(Object.entries(x).filter(([kk, xx]) => kk.toUpperCase() === s || hit(xx)))
              : x,
        ]),
      );
    }
  }
  const text = JSON.stringify(v, null, 1);
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const end = Math.min(text.length, start + cap);
  return { totalChars: text.length, offset: start, nextOffset: end < text.length ? end : null, text: text.slice(start, end) };
}
