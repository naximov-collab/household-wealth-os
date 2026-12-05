/**
 * Pure helpers for the desktop Scout scores job (no I/O).
 */

import { ymd } from "./scout-filing-signals.mjs";

const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const out = {
    ifStale: false,
    skipPublish: false,
    publishOnly: false,
    dryRun: false,
    local: false,
    limit: 0,
    concurrency: 4,
    skipBrief: false,
  };
  for (const a of argv) {
    if (a === "--if-stale") out.ifStale = true;
    else if (a === "--skip-publish") out.skipPublish = true;
    else if (a === "--publish-only") out.publishOnly = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--local") out.local = true;
    else if (a === "--skip-brief") out.skipBrief = true;
    else if (a.startsWith("--limit=")) {
      const n = Number(a.slice("--limit=".length));
      if (Number.isFinite(n) && n > 0) out.limit = Math.floor(n);
    } else if (a.startsWith("--concurrency=")) {
      const n = Number(a.slice("--concurrency=".length));
      if (Number.isFinite(n) && n > 0) out.concurrency = Math.min(8, Math.floor(n));
    }
  }
  return out;
}

/**
 * After a successful tape publish the nightly job reruns the 12-month
 * check on the full index, then the quiet brief. A limited smoke must
 * not replace scout-brief-gates.json.
 * @param {{ skipPublish?: boolean, local?: boolean, limit?: number }} args
 * @returns {{ backtest: string[] | null, brief: string[], candle: string[] }}
 */
/**
 * One readable line from a Wrangler failure. The D1 import API prints a
 * multi-line banner and "Authentication error [code: 10000]" when the
 * OAuth token is mid-refresh.
 * @param {string} text
 */
export function publishErrorLine(text) {
  const lines = String(text)
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    lines.find((line) => /authentication error/i.test(line)) ||
    lines.find((line) => /\[code: \d+\]/.test(line)) ||
    lines.find((line) => /error/i.test(line)) ||
    "publish failed"
  );
}

export function followupPlan(args) {
  const brief = ["--silent", "--plain"];
  const candle = ["--silent", "--plain"];
  if (args.skipPublish) {
    brief.push("--skip-publish");
    candle.push("--skip-publish");
  }
  if (args.local) {
    brief.push("--local");
    candle.push("--local");
  }
  if (args.limit > 0) {
    brief.push(`--limit=${args.limit}`);
    // A short smoke must not replace the published weekly list.
    if (!candle.includes("--skip-publish")) candle.push("--skip-publish");
    candle.push(`--limit=${args.limit}`);
    return { backtest: null, brief, candle };
  }
  return { backtest: ["--all"], brief, candle };
}

/**
 * Calendar parts in a market's time zone (America/New_York by default).
 * @param {Date} [now]
 * @param {string} [timeZone]
 */
function etParts(now = new Date(), timeZone = "America/New_York") {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const map = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value]),
  );
  return {
    weekday: WEEKDAY[map.weekday] ?? 0,
    year: map.year,
    month: map.month,
    day: map.day,
    hour: Number(map.hour),
    minute: Number(map.minute),
    ymd: `${map.year}-${map.month}-${map.day}`,
  };
}

/**
 * Last completed US cash session (16:30 ET buffer after the 16:00 close).
 * Weekends and pre-close weekdays roll back to the previous weekday.
 * @param {Date} [now]
 */
export function latestUsCashSessionDay(now = new Date()) {
  return latestSessionDay(MARKETS.US, now);
}

/**
 * Full-day exchange holidays, 2026–27. A minor holiday missing here only means
 * one day's session signals do not fire for that market; nothing breaks.
 */
const HOLIDAYS = {
  US: [
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
    "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
    "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  ],
  UK: [
    "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31",
    "2026-12-25", "2026-12-28",
    "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30",
    "2027-12-27", "2027-12-28",
  ],
  EU: [
    "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-01", "2026-12-24", "2026-12-25",
    "2026-12-31",
    "2027-01-01", "2027-03-26", "2027-03-29", "2027-12-24", "2027-12-31",
  ],
  JP: [
    "2026-01-01", "2026-01-02", "2026-01-12", "2026-02-11", "2026-02-23", "2026-03-20",
    "2026-04-29", "2026-05-04", "2026-05-05", "2026-05-06", "2026-07-20", "2026-08-11",
    "2026-09-21", "2026-09-22", "2026-09-23", "2026-10-12", "2026-11-03", "2026-11-23",
    "2026-12-31",
  ],
};

/**
 * Close time plus a 30-minute buffer for late prints, in the market's own zone.
 * @typedef {{ id: string, timeZone: string, doneHour: number, doneMinute: number, holidays: Set<string> }} Market
 */
const MARKETS = {
  US: { id: "US", timeZone: "America/New_York", doneHour: 16, doneMinute: 30, holidays: new Set(HOLIDAYS.US) },
  UK: { id: "UK", timeZone: "Europe/London", doneHour: 17, doneMinute: 0, holidays: new Set(HOLIDAYS.UK) },
  EU: { id: "EU", timeZone: "Europe/Paris", doneHour: 18, doneMinute: 0, holidays: new Set(HOLIDAYS.EU) },
  JP: { id: "JP", timeZone: "Asia/Tokyo", doneHour: 15, doneMinute: 30, holidays: new Set(HOLIDAYS.JP) },
};

/** Which market a Yahoo code trades on. Coins (-GBP, -USD) are not sessions. */
export function marketFor(symbol) {
  const s = String(symbol).toUpperCase();
  if (/-(GBP|USD|EUR)$/.test(s)) return null;
  if (s.endsWith(".L")) return MARKETS.UK;
  if (s.endsWith(".T")) return MARKETS.JP;
  if (/\.[A-Z]{1,3}$/.test(s)) return MARKETS.EU;
  return MARKETS.US;
}

/**
 * Last completed session on a market: weekends and holidays roll back, and
 * today counts only once the market has closed (plus the buffer).
 * @param {Market} market
 * @param {Date} [now]
 */
function latestSessionDay(market, now = new Date()) {
  let cursor = new Date(now.getTime());
  for (let i = 0; i < 10; i++) {
    const p = etParts(cursor, market.timeZone);
    const weekday = p.weekday >= 1 && p.weekday <= 5;
    const open = weekday && !market.holidays.has(p.ymd);
    const closed = p.hour > market.doneHour || (p.hour === market.doneHour && p.minute >= market.doneMinute);
    // After stepping back a day, that session is already complete.
    if (open && (closed || i > 0)) return p.ymd;
    cursor = new Date(cursor.getTime() - 24 * 3600 * 1000);
  }
  return etParts(now, market.timeZone).ymd;
}

/**
 * The session a symbol's bars should end on. Coins trade every day: their
 * last finished UTC day.
 * @param {string} symbol
 * @param {Date} [now]
 */
export function sessionDayFor(symbol, now = new Date()) {
  const market = marketFor(symbol);
  if (!market) {
    return new Date(now.getTime() - 24 * 3600 * 1000).toISOString().slice(0, 10);
  }
  return latestSessionDay(market, now);
}

/**
 * The newest finished session across the US, London and continental Europe:
 * the date the night's scores must reach. Using the US date alone skipped
 * the run on a US holiday (Thanksgiving) while London and Paris had traded.
 * Tokyo is left out: its close lands in the UK morning, and two names do not
 * justify a rerun.
 * @param {Date} [now]
 */
export function latestScoredSessionDay(now = new Date()) {
  return [MARKETS.US, MARKETS.UK, MARKETS.EU]
    .map((market) => latestSessionDay(market, now))
    .reduce((a, b) => (b > a ? b : a));
}

/**
 * Drop bars after the session — a still-trading day's partial bar would read
 * as a finished candle. Keeps the series untouched when nothing is later.
 * @template {[string, ...unknown[]]} B
 * @param {B[]} bars
 * @param {string} sessionDay
 * @returns {B[]}
 */
export function trimToSession(bars, sessionDay) {
  if (!Array.isArray(bars) || bars.length === 0 || !sessionDay) return bars;
  if (bars[bars.length - 1][0] <= sessionDay) return bars;
  return bars.filter((b) => b[0] <= sessionDay);
}

/**
 * @param {{ sessionDay?: string, items?: Record<string, unknown> } | null | undefined} overlay
 * @param {string} sessionDay
 * @param {number} universeSize
 */
export function overlayCoversLatestSession(overlay, sessionDay, universeSize) {
  if (!overlay || overlay.sessionDay !== sessionDay) return false;
  const n = overlay.items ? Object.keys(overlay.items).length : 0;
  if (universeSize <= 0) return n > 0;
  return n / universeSize >= 0.8;
}

/**
 * @param {{ asOf?: string, sessionDay?: string, items?: Record<string, object> } | null} previous
 * @param {{ asOf: string, sessionDay: string, items: Record<string, object> }} next
 */
const SESSION_FACT_KEYS = [
  "rangePosition",
  "volumeVsMedian",
  "tightRange",
  "signalScore",
  "p",
  "x",
  "t",
  "s",
];

const FILING_FACT_KEYS = [
  "form4FileDate",
  "form4BuyerCount",
  "form4PurchaseCount",
  "new13f",
  "f",
  "b",
  "q",
  "h",
];

function withoutSessionFacts(row) {
  if (!row || typeof row !== "object") return row;
  const next = { ...row };
  for (const key of SESSION_FACT_KEYS) delete next[key];
  for (const key of FILING_FACT_KEYS) delete next[key];
  return next;
}

function withoutFilingFacts(row) {
  if (!row || typeof row !== "object") return row;
  const next = { ...row };
  for (const key of FILING_FACT_KEYS) delete next[key];
  return next;
}

export function mergeOverlays(previous, next) {
  const prevItems =
    previous?.items && typeof previous.items === "object" ? previous.items : {};
  const sameSession = Boolean(
    previous?.sessionDay && previous.sessionDay === next.sessionDay,
  );
  const carried = {};
  for (const [symbol, row] of Object.entries(prevItems)) {
    const base = sameSession ? row : withoutSessionFacts(row);
    carried[symbol] = withoutFilingFacts(base);
  }
  return {
    asOf: next.asOf,
    sessionDay: next.sessionDay,
    items: {
      ...carried,
      ...next.items,
    },
  };
}

/** Safe filename for a Yahoo symbol. */
export function symbolCacheName(symbol) {
  return `${String(symbol).trim().toUpperCase().replace(/[^A-Z0-9._-]/g, "_")}.json`;
}

/**
 * Cached bars are fresh when the last candle is on/after the latest session.
 * @param {{ lastDay?: string, bars?: unknown[] } | null} cache
 * @param {string} sessionDay
 */
export function barsAreFresh(cache, sessionDay) {
  if (!cache?.lastDay || !Array.isArray(cache.bars) || cache.bars.length === 0) {
    return false;
  }
  return cache.lastDay >= sessionDay;
}

/**
 * @param {string} json
 */
function sqlEscape(json) {
  return json.replaceAll("'", "''");
}

function roundScore(n, digits) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const f = 10 ** digits;
  return Math.round(Number(n) * f) / f;
}

function wholeCount(n) {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1) return null;
  return v;
}

function roundClose(n) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const abs = Math.abs(Number(n));
  return roundScore(n, abs >= 1 ? 2 : 4);
}

/**
 * D1 SQL statements cap around 100 KB. Full-precision overlay JSON is larger;
 * round RSI / drawdown / momentum / lastClose, drop lastDay, and use short
 * keys on the wire (`r` / `d` / `m` / `c`, plus `p` / `x` / `t` only when a
 * session fact passed and the overlay has a session day). Dated Form 4
 * buys use `f` / `b` / `q` and a first-time 13F uses `h`, only when that
 * filing passed. `s` is the published sum, and only when a real signal
 * key is present. Local `scout-tape-scores.json` stays full precision.
 * @param {{ asOf: string, sessionDay: string, items: Record<string, object> }} overlay
 */
export function compactOverlayForD1(overlay) {
  const items = {};
  for (const [symbol, row] of Object.entries(overlay.items ?? {})) {
    if (!row || typeof row !== "object") continue;
    const rec = /** @type {Record<string, unknown>} */ (row);
    const compact = {};
    const rsi = rec.rsi == null ? null : roundScore(rec.rsi, 1);
    const drawdown = roundScore(rec.drawdownFromHigh, 4);
    const momentum = roundScore(rec.momentum, 4);
    const lastClose = roundClose(rec.lastClose ?? rec.c);
    if (rsi != null) compact.r = rsi;
    if (drawdown != null) compact.d = drawdown;
    if (momentum != null) compact.m = momentum;
    if (lastClose != null) compact.c = lastClose;
    if (overlay.sessionDay) {
      const rangePosition = roundScore(rec.rangePosition ?? rec.p, 2);
      const volumeVsMedian = roundScore(rec.volumeVsMedian ?? rec.x, 2);
      const tightRange = roundScore(rec.tightRange ?? rec.t, 2);
      if (rangePosition != null && volumeVsMedian != null) {
        compact.p = rangePosition;
        compact.x = volumeVsMedian;
      }
      if (tightRange != null) compact.t = tightRange;
    }
    const fileDate = ymd(rec.form4FileDate ?? rec.f);
    const buyers = wholeCount(rec.form4BuyerCount ?? rec.b);
    const purchases = wholeCount(rec.form4PurchaseCount ?? rec.q);
    if (fileDate && buyers != null && purchases != null) {
      compact.f = fileDate;
      compact.b = buyers;
      compact.q = purchases;
    }
    const signalScore = roundScore(rec.signalScore ?? rec.s, 1);
    if (
      signalScore != null &&
      signalScore > 0 &&
      (compact.p != null || compact.t != null || compact.f != null)
    ) {
      compact.s = signalScore;
    }
    if (Object.keys(compact).length === 0) continue;
    items[symbol] = compact;
  }
  return {
    asOf: overlay.asOf,
    sessionDay: overlay.sessionDay,
    items,
  };
}

const D1_SQL_MAX_BYTES = 100_000;

/**
 * One-row upsert for D1 `scout_tape_scores`.
 * @param {{ asOf: string, sessionDay: string, items: Record<string, unknown> }} overlay
 */
export function sqlUpsertScores(overlay) {
  const compact = compactOverlayForD1(overlay);
  const payload = sqlEscape(JSON.stringify(compact));
  const asOf = sqlEscape(compact.asOf);
  const sessionDay = sqlEscape(compact.sessionDay);
  const sql =
    "INSERT INTO scout_tape_scores (id, as_of, session_day, payload, updated_at)\n" +
    `VALUES (1, '${asOf}', '${sessionDay}', '${payload}', '${asOf}')\n` +
    "ON CONFLICT(id) DO UPDATE SET\n" +
    "  as_of = excluded.as_of,\n" +
    "  session_day = excluded.session_day,\n" +
    "  payload = excluded.payload,\n" +
    "  updated_at = excluded.updated_at;\n";
  if (sql.length > D1_SQL_MAX_BYTES) {
    throw new Error(
      `D1 upsert is ${sql.length} bytes (limit ${D1_SQL_MAX_BYTES}). Compact the overlay further.`,
    );
  }
  return sql;
}

/**
 * @template T, R
 * @param {T[]} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<R>} worker
 */
export async function mapPool(items, concurrency, worker) {
  const n = Math.max(1, Math.min(concurrency, items.length || 1));
  const out = new Array(items.length);
  let next = 0;
  async function loop() {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: n }, () => loop()));
  return out;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** Exchange-local calendar day for a Yahoo candle stamp. */
export function candleDay(unixSec, gmtoffsetSec) {
  const local = new Date((unixSec + gmtoffsetSec) * 1000);
  return `${local.getUTCFullYear()}-${pad2(local.getUTCMonth() + 1)}-${pad2(local.getUTCDate())}`;
}
