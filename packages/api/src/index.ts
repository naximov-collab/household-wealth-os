import { Hono } from "hono";
import { accessConfigFromEnv, hasAccess, isSameOriginRequest } from "./access";
import { readContext, readTaxInput, type TaxReadInput } from "./taxRead";
import { TAX_FILE_MAX_CHARS, getTaxFile, isTaxFileId, putTaxFile, taxFileMeta } from "./taxFiles";
import {
  HOUSEHOLD_MAX_BYTES,
  getHouseholdMeta,
  getHouseholdPayload,
  parseEnvelope,
  putHouseholdPayload,
} from "./household";
import {
  barsSince,
  ensureBenchmarkSymbols,
  readTapeSeries,
  refreshSymbolTape,
  runTapeCronWithAlerts,
} from "./tape";
import {
  evaluateAlertsForSymbols,
  listAlertRules,
  listAlerts,
  markAlertRead,
  revokeAlertProfile,
  syncAlertRules,
  unreadAlertCount,
} from "./alerts";
import {
  fetchFx,
  fetchYahooHistory,
  fetchYahooQuote,
  fetchYahooQuotes,
  isHistoryInterval,
  isHistoryRange,
  isYahooSymbol,
} from "./yahoo";
import {
  PUSH_SUBJECT,
  countPushSubscriptions,
  deletePushSubscription,
  hasPushSubscription,
  parseSubscription,
  pushRuleAlerts,
  runScanChangeCheck,
  runScanWatchdog,
  savePushSubscription,
} from "./push";
import { mergeHeldWeekly, readHeldWeekly, updateHeldWeekly } from "./heldWeekly";
import { parseVapidSecret, sendWebPush } from "./webPush";
import { handleCoachRelay, type CoachRelayBody } from "./coach";
import { fetchNewsForSymbol, NEWS_TTL_SEC } from "./news";
import { syncSymbols, listSymbols } from "./symbols";
import { getOrFetchInstrument } from "./instruments";
import {
  fetchYahooSearch,
  isYahooSymbol as isYahooSym,
} from "./yahoo";
import { buildUniverseSnapshot, expandScoutBrief, parseTapeScores } from "./universe";
import { expandScoutCandle } from "./candleScan";
import { buildFundamentals } from "./fundamentals";
import {
  buildEarningsEvents,
  listCalendarEvents,
  parseEventSymbols,
} from "./events";

/** Cap Yahoo fan-out so a cold spark miss stays under free subrequest budget. */
const PRICES_YAHOO_CONCURRENCY = 8;
const PRICES_SYMBOLS_MAX_CHARS = 2_048;
/** Quotes are shared across the household; two minutes bounds Yahoo subrequests. */
const QUOTE_TTL_SEC = 120;
/** Weekly closes only change at the week's end; six hours keeps a Monday morning fresh. */
const HISTORY_TTL_SEC = 6 * 3600;
/** Daily tape can be shared across devices; one hour is enough between cron fills. */
const TAPE_TTL_SEC = 3600;
/** Symbol search is public metadata. */
const SEARCH_TTL_SEC = 86_400;
/** Instrument master changes slowly. */
const INSTRUMENT_TTL_SEC = 7 * 86_400;
/** Universe snapshot — tape-enriched seed. */
const UNIVERSE_TTL_SEC = 3600;
/** Fundamentals summary. */
const FUNDAMENTALS_TTL_SEC = 86_400;
/** Earnings calendar for held / watched names. */
const EVENTS_TTL_SEC = 6 * 3600;
/** Cron refreshes this many symbols per run (free-tier 10 ms CPU). */
const TAPE_CRON_BATCH = 3;

export type Env = {
  DB: D1Database;
  AI?: Ai;
  HOUSEHOLD_DEK?: string;
  /** Private VAPID JWK (EC P-256 with d) — signs Web Push requests. */
  VAPID_PRIVATE_JWK?: string;
  ACCESS_AUD?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_ALLOWED_EMAILS?: string;
};

const app = new Hono<{ Bindings: Env }>();

// Hono's default error response bypasses the /api/* middleware, so a thrown
// error would leave without the security headers. Never echo error details.
app.onError((_err, c) => {
  const res = c.json({ error: "Internal error" }, 500);
  applyApiHeaders(res.headers);
  return res;
});

app.use("/api/*", async (c, next) => {
  if (!isSameOriginRequest(c.req.raw)) {
    const denied = c.json({ error: "Unauthorized" }, 403);
    applyApiHeaders(denied.headers);
    return denied;
  }
  if (!(await hasAccess(c.executionCtx, c.req.raw, accessConfigFromEnv(c.env)))) {
    const denied = c.json({ error: "Unauthorized" }, 403);
    applyApiHeaders(denied.headers);
    return denied;
  }
  await next();
  applyApiHeaders(c.res.headers);
});

app.get("/api/health", (c) =>
  c.json({ ok: true, service: "wealth-os", freeTier: true }),
);

app.get("/api/quote", async (c) => {
  const symbol = c.req.query("symbol");
  if (!symbol || !isYahooSymbol(symbol)) {
    return c.json({ error: "symbol required" }, 400);
  }
  const cached = await cacheMatch(c.req.raw, QUOTE_TTL_SEC);
  if (cached) return cached;
  const q = await fetchYahooQuote(symbol);
  if (!q) return c.json({ error: "quote unavailable" }, 404);
  return cachePut(c, c.req.raw, q, QUOTE_TTL_SEC);
});

app.get("/api/fx", async (c) => {
  const cached = await cacheMatch(c.req.raw, QUOTE_TTL_SEC);
  if (cached) return cached;
  const fx = await fetchFx();
  return cachePut(c, c.req.raw, fx, QUOTE_TTL_SEC);
});

/**
 * Closes for one symbol. Crypto uses 1wk/1mo; Markets benchmarks and the tape
 * use 1d (bounded ranges keep bodies under the byte cap).
 */
app.get("/api/history", async (c) => {
  const symbol = c.req.query("symbol");
  const range = c.req.query("range") ?? "5y";
  const interval = c.req.query("interval") ?? "1wk";
  if (!symbol || !isYahooSymbol(symbol)) {
    return c.json({ error: "symbol required" }, 400);
  }
  if (!isHistoryRange(range) || !isHistoryInterval(interval)) {
    return c.json({ error: "unsupported range or interval" }, 400);
  }
  const cached = await cacheMatch(c.req.raw, HISTORY_TTL_SEC);
  if (cached) return cached;
  // `div=1` adds the dividends paid over the range (total-return look-backs).
  const history = await fetchYahooHistory(symbol, range, interval, { dividends: c.req.query("div") === "1" });
  if (!history) return c.json({ error: "history unavailable" }, 404);
  return cachePut(c, c.req.raw, history, HISTORY_TTL_SEC);
});

/**
 * Household daily OHLCV from D1. `?symbols=VWRL.L,VUAG.L` (≤ 40) and optional
 * `?since=YYYY-MM-DD` so a phone open pulls only the missing days. Cold miss
 * fills from Yahoo for up to three symbols in this request.
 */
app.get("/api/tape", async (c) => {
  const sinceRaw = c.req.query("since");
  const since =
    sinceRaw && /^\d{4}-\d{2}-\d{2}$/.test(sinceRaw) ? sinceRaw : null;
  const raw = c.req.query("symbols") ?? "VWRL.L,VUAG.L";
  if (raw.length > PRICES_SYMBOLS_MAX_CHARS) {
    return c.json({ error: "Too many symbols" }, 400);
  }
  const symbols = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(isYahooSymbol),
    ),
  ].slice(0, 40);
  if (symbols.length === 0) {
    return c.json({ error: "symbols required" }, 400);
  }

  await ensureBenchmarkSymbols(c.env.DB);

  const out: Record<
    string,
    {
      bars: ReturnType<typeof barsSince>;
      currency: string | null;
      updatedAt: string;
      source: "yahoo";
    }
  > = {};
  let fills = 0;
  for (const symbol of symbols) {
    let series = await readTapeSeries(c.env.DB, symbol);
    if (!series && fills < TAPE_CRON_BATCH) {
      series = await refreshSymbolTape(c.env.DB, symbol, "5y");
      fills += 1;
    }
    if (!series) continue;
    out[symbol] = {
      bars: barsSince(series.bars, since),
      currency: series.currency,
      updatedAt: series.updatedAt,
      source: "yahoo",
    };
  }

  return cachePut(
    c,
    c.req.raw,
    { symbols: out, asOf: new Date().toISOString() },
    TAPE_TTL_SEC,
  );
});

/** Register household symbols (held / watch / closed) — tickers only, no amounts. */
app.put("/api/symbols", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400, noStore());
  }
  const raw = (body as { symbols?: unknown })?.symbols;
  if (!Array.isArray(raw)) {
    return c.json({ error: "symbols array required" }, 400, noStore());
  }
  const entries = raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      symbol: String(r.symbol ?? "").toUpperCase(),
      source: String(r.source ?? "watch") as import("./tape").SymbolSource,
    }))
    .filter((r) => r.symbol && isYahooSym(r.symbol));
  const result = await syncSymbols(c.env.DB, entries);
  return c.json({ ok: true, ...result }, { headers: noStore() });
});

app.get("/api/symbols", async (c) => {
  const rows = await listSymbols(c.env.DB);
  return c.json(
    {
      symbols: rows,
      count: rows.length,
      asOf: new Date().toISOString(),
    },
    { headers: noStore() },
  );
});

app.get("/api/search", async (c) => {
  const q = c.req.query("q")?.trim() ?? "";
  if (q.length < 1) {
    return c.json({ error: "q required" }, 400);
  }
  const cached = await cacheMatch(c.req.raw, SEARCH_TTL_SEC);
  if (cached) return cached;
  const hits = await fetchYahooSearch(q);
  return cachePut(
    c,
    c.req.raw,
    { q, hits, asOf: new Date().toISOString() },
    SEARCH_TTL_SEC,
  );
});

app.get("/api/instrument", async (c) => {
  const symbol = c.req.query("symbol")?.trim().toUpperCase();
  if (!symbol || !isYahooSym(symbol)) {
    return c.json({ error: "symbol required" }, 400);
  }
  const cached = await cacheMatch(c.req.raw, INSTRUMENT_TTL_SEC);
  if (cached) return cached;
  const inst = await getOrFetchInstrument(c.env.DB, symbol);
  if (!inst) return c.json({ error: "instrument unavailable" }, 404);
  return cachePut(
    c,
    c.req.raw,
    {
      symbol: inst.symbol,
      name: inst.name,
      exchange: inst.exchange,
      currency: inst.currency,
      quoteType: inst.quoteType,
      sector: inst.sector,
      updatedAt: inst.updatedAt,
    },
    INSTRUMENT_TTL_SEC,
  );
});

async function loadScoutTapeScores(
  db: D1Database,
): Promise<ReturnType<typeof parseTapeScores>> {
  try {
    const row = await db
      .prepare("SELECT as_of, payload FROM scout_tape_scores WHERE id = 1")
      .first<{ as_of: string; payload: string }>();
    if (!row?.payload) return null;
    return parseTapeScores(JSON.parse(row.payload) as unknown);
  } catch {
    return null;
  }
}

/** Separate column. A missing column or a fat brief must not drop tape scores. */
async function loadScoutBrief(db: D1Database) {
  try {
    const row = await db
      .prepare("SELECT brief FROM scout_tape_scores WHERE id = 1")
      .first<{ brief: string | null }>();
    if (!row?.brief) return null;
    return expandScoutBrief(JSON.parse(row.brief) as unknown);
  } catch {
    return null;
  }
}

/** Separate column. A missing column must not break Scout. */
async function loadScoutCandle(db: D1Database) {
  try {
    const row = await db
      .prepare("SELECT candle FROM scout_tape_scores WHERE id = 1")
      .first<{ candle: string | null }>();
    if (!row?.candle) return null;
    return expandScoutCandle(JSON.parse(row.candle) as unknown);
  } catch {
    return null;
  }
}

async function loadScoutPublishedAt(db: D1Database): Promise<string | null> {
  try {
    const row = await db
      .prepare("SELECT updated_at FROM scout_tape_scores WHERE id = 1")
      .first<{ updated_at: string | null }>();
    return row?.updated_at ?? null;
  } catch {
    return null;
  }
}

/**
 * The desktop weekly scan, with each holding's row replaced by the Worker's
 * own nightly read when that is newer. `asOf` stays the desktop scan's day;
 * `publishedAt` is when the home computer last published, for the stale banner.
 */
app.get("/api/scout-candle", async (c) => {
  const db = c.env.DB;
  const desktop = await loadScoutCandle(db);
  let held: Awaited<ReturnType<typeof readHeldWeekly>> = [];
  try {
    held = await readHeldWeekly(db);
  } catch {
    held = [];
  }
  const merged = mergeHeldWeekly(desktop, held);
  const scan = merged ? { ...merged.scan, asOf: desktop?.asOf || merged.scan.asOf } : null;
  const publishedAt = await loadScoutPublishedAt(db);
  return c.json({ scan, publishedAt }, { headers: noStore() });
});

app.get("/api/universe", async (c) => {
  const set = c.req.query("set") ?? "all";
  const cached = await cacheMatch(c.req.raw, UNIVERSE_TTL_SEC);
  if (cached) return cached;
  const tapeScores = await loadScoutTapeScores(c.env.DB);
  const brief = await loadScoutBrief(c.env.DB);
  const snapshot = buildUniverseSnapshot({ set, tapeScores, brief });
  return cachePut(c, c.req.raw, snapshot, UNIVERSE_TTL_SEC);
});

app.get("/api/fundamentals", async (c) => {
  const symbol = c.req.query("symbol")?.trim().toUpperCase();
  if (!symbol || !isYahooSym(symbol)) {
    return c.json({ error: "symbol required" }, 400);
  }
  const cached = await cacheMatch(c.req.raw, FUNDAMENTALS_TTL_SEC);
  if (cached) return cached;
  const payload = await buildFundamentals(c.env.DB, symbol);
  if (!payload) return c.json({ error: "fundamentals unavailable" }, 404);
  return cachePut(c, c.req.raw, payload, FUNDAMENTALS_TTL_SEC);
});

app.get("/api/events", async (c) => {
  const cached = await cacheMatch(c.req.raw, EVENTS_TTL_SEC);
  if (cached) return cached;
  const symbols = parseEventSymbols(c.req.query("symbols") ?? "");
  const withinRaw = Number(
    c.req.query("withinDays") ?? c.req.query("within") ?? "14",
  );
  const withinDays = Number.isFinite(withinRaw) ? withinRaw : 14;
  // No symbols → curated calendar only (Scout overlay; no Yahoo fan-out).
  if (symbols.length === 0) {
    const asOf = new Date().toISOString();
    const events = listCalendarEvents({ withinDays, asOf });
    return cachePut(c, c.req.raw, { events, asOf }, EVENTS_TTL_SEC);
  }
  const payload = await buildEarningsEvents(symbols, { withinDays });
  return cachePut(c, c.req.raw, payload, EVENTS_TTL_SEC);
});

app.get("/api/prices", async (c) => {
  const cached = await cacheMatch(c.req.raw, QUOTE_TTL_SEC);
  if (cached) return cached;
  const raw = c.req.query("symbols") ?? "";
  if (raw.length > PRICES_SYMBOLS_MAX_CHARS) {
    return c.json({ error: "Too many symbols" }, 400);
  }
  const symbols = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(isYahooSymbol),
    ),
  ].slice(0, 40);

  const needed = [...new Set([...symbols, "USDGBP=X", "EURGBP=X"])];
  const quotes = await fetchYahooQuotes(needed, PRICES_YAHOO_CONCURRENCY);
  const fx = {
    usdGbp: quotes["USDGBP=X"]?.price ?? 0.75,
    eurGbp: quotes["EURGBP=X"]?.price ?? 0.85,
  };

  const cleaned: Record<string, (typeof quotes)[string]> = {};
  for (const sym of symbols) {
    const q = quotes[sym];
    if (q) cleaned[sym] = q;
  }

  return cachePut(
    c,
    c.req.raw,
    { fx, quotes: cleaned, asOf: new Date().toISOString() },
    QUOTE_TTL_SEC,
  );
});

/** Server alert centre — symbols and thresholds only. */
app.get("/api/alerts", async (c) => {
  const unreadOnly = c.req.query("unread") === "1";
  const items = await listAlerts(c.env.DB, { unreadOnly });
  const unread = await unreadAlertCount(c.env.DB);
  return c.json({ items, unread, asOf: new Date().toISOString() }, {
    headers: noStore(),
  });
});

app.get("/api/alert-rules", async (c) => {
  const rules = await listAlertRules(c.env.DB);
  return c.json(
    {
      rules: rules.map((r) => ({
        id: r.id,
        symbol: r.symbol,
        kind: r.kind,
        threshold: r.threshold,
      })),
      asOf: new Date().toISOString(),
    },
    { headers: noStore() },
  );
});

app.put("/api/alert-rules", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400, noStore());
  }
  const rules = (body as { rules?: unknown })?.rules;
  if (!Array.isArray(rules)) {
    return c.json({ error: "rules array required" }, 400, noStore());
  }
  const parsed = rules
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      id: String(r.id ?? ""),
      symbol: String(r.symbol ?? "").toUpperCase(),
      kind: String(r.kind ?? "") as import("@investment-tracker/engine").AlertRuleKind,
      threshold: Number(r.threshold ?? 0),
    }))
    .filter((r) => r.id && r.symbol && r.kind);
  const replace = c.req.query("replace") === "1";
  if (parsed.length === 0 && !replace) {
    return c.json(
      { ok: true, synced: 0, skipped: "empty" },
      { headers: noStore() },
    );
  }
  const result = await syncAlertRules(c.env.DB, parsed, { replace });
  return c.json({ ok: true, ...result }, { headers: noStore() });
});

app.patch("/api/alerts/:id/read", async (c) => {
  const id = c.req.param("id");
  const ok = await markAlertRead(c.env.DB, id);
  if (!ok) return c.json({ error: "Not found" }, 404, noStore());
  return c.json({ ok: true }, { headers: noStore() });
});

app.delete("/api/alert-profile", async (c) => {
  await revokeAlertProfile(c.env.DB);
  return c.json({ ok: true }, { headers: noStore() });
});

/** Coach LLM relay — API keys pass through, never stored. */
app.post("/api/coach", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: "Invalid JSON" }, 400, noStore());
  }
  if (!body || typeof body !== "object") {
    return c.json({ ok: false, error: "Body required" }, 400, noStore());
  }
  const relay = body as CoachRelayBody;
  if (
    relay.mode !== "test" &&
    relay.mode !== "briefing" &&
    relay.mode !== "steelman" &&
    relay.mode !== "calibration"
  ) {
    return c.json(
      { ok: false, error: "mode must be test, briefing, steelman, or calibration" },
      400,
      noStore(),
    );
  }
  if (!relay.provider || typeof relay.provider !== "object") {
    return c.json({ ok: false, error: "provider required" }, 400, noStore());
  }
  try {
    const result = await handleCoachRelay(relay, c.env.AI);
    const status = result.ok ? 200 : 502;
    return c.json(result, status, noStore());
  } catch {
    // Never surface the global "Internal error" 500 to Coach callers —
    // steelman / briefing UI expects `{ ok: false, error }`.
    return c.json(
      { ok: false, error: "Coach relay failed — check AI provider in Settings" },
      502,
      noStore(),
    );
  }
});

/**
 * Tax tracker reader. Multipart: `context` (JSON: today, streams, categories,
 * examples) and one of `text`, `image` (a data URL the browser has already
 * shrunk) or `pdf` (a file). Returns proposed entries, each checked.
 */
app.post("/api/tax/read", async (c) => {
  if (!c.env.AI) return c.json({ ok: false, error: "Reading is not available" }, 503, noStore());
  const len = Number(c.req.header("content-length") ?? "0");
  if (len > TAX_FILE_MAX_CHARS) return c.json({ ok: false, error: "Too large" }, 413, noStore());
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ ok: false, error: "Form data required" }, 400, noStore());
  }
  let ctxRaw: unknown;
  try {
    ctxRaw = JSON.parse(String(form.get("context") ?? ""));
  } catch {
    ctxRaw = null;
  }
  const ctx = readContext(ctxRaw);
  if (!ctx) return c.json({ ok: false, error: "context required" }, 400, noStore());
  const name = String(form.get("name") ?? "").slice(0, 120) || undefined;
  const text = form.get("text");
  const image = form.get("image");
  const pdf = form.get("pdf");
  let input: TaxReadInput | null = null;
  if (typeof text === "string" && text.trim()) input = { kind: "text", text, name };
  else if (typeof image === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(image)) input = { kind: "image", dataUrl: image, name };
  else if (pdf && typeof pdf !== "string") input = { kind: "pdf", file: pdf, name: name ?? "document.pdf" };
  if (!input) return c.json({ ok: false, error: "text, image or pdf required" }, 400, noStore());
  try {
    const result = await readTaxInput(c.env.AI, input, ctx);
    return c.json({ ok: true, ...result }, 200, noStore());
  } catch (err) {
    // The reason only (never the document), for the Workers log.
    console.error("tax read failed:", err instanceof Error ? err.message.slice(0, 300) : "unknown");
    return c.json({ ok: false, error: "The reader could not read that just now. Try again." }, 502, noStore());
  }
});

/** Encrypted original as base64 text (ciphertext only); id = SHA-256 of the original file. */
app.put("/api/tax/file/:id", async (c) => {
  const id = c.req.param("id");
  if (!isTaxFileId(id)) return c.json({ error: "bad id" }, 400, noStore());
  const len = Number(c.req.header("content-length") ?? "0");
  if (!len || len > TAX_FILE_MAX_CHARS) return c.json({ error: "Too large" }, 413, noStore());
  const existing = await taxFileMeta(c.env.DB, id);
  if (existing) return c.json({ ok: true, existed: true, addedAt: existing.addedAt }, 200, noStore());
  const text = await c.req.text();
  if (!text.length || text.length > TAX_FILE_MAX_CHARS) return c.json({ error: "Too large" }, 413, noStore());
  await putTaxFile(c.env.DB, id, text);
  return c.json({ ok: true, existed: false }, 200, noStore());
});

app.get("/api/tax/file/:id", async (c) => {
  const id = c.req.param("id");
  if (!isTaxFileId(id)) return c.json({ error: "bad id" }, 400, noStore());
  const text = await getTaxFile(c.env.DB, id);
  if (!text) return c.json({ error: "not found" }, 404, noStore());
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=us-ascii", ...noStore() } });
});

app.get("/api/news", async (c) => {
  const symbol = c.req.query("symbol")?.trim();
  if (!symbol || !isYahooSymbol(symbol)) {
    return c.json({ error: "symbol required" }, 400, noStore());
  }
  const cached = await cacheMatch(c.req.raw, NEWS_TTL_SEC);
  if (cached) return cached;
  try {
    const items = await fetchNewsForSymbol(symbol);
    return cachePut(
      c,
      c.req.raw,
      {
        symbol: symbol.toUpperCase(),
        items,
        asOf: new Date().toISOString(),
        unavailable: false,
      },
      NEWS_TTL_SEC,
    );
  } catch {
    // Soft empty: steelman UI treats this as "no headlines", not a hard error.
    // Avoid 5xx so households never see raw "(500)" / "(502)" status codes.
    return c.json(
      {
        symbol: symbol.toUpperCase(),
        items: [],
        asOf: new Date().toISOString(),
        unavailable: true,
      },
      200,
      noStore(),
    );
  }
});

app.get("/api/household/key", (c) => {
  // `wrangler secret put` from a Windows terminal can keep a trailing CR/LF;
  // without the trim every save failed with a silent 503 (2026-09 → 2026-11).
  const dek = c.env.HOUSEHOLD_DEK?.trim();
  if (!dek || !/^[0-9a-fA-F]{64}$/.test(dek)) {
    return c.json({ error: "Key not configured" }, 503);
  }
  return c.json({ dek }, { headers: noStore() });
});

app.get("/api/household/meta", async (c) => {
  const meta = await getHouseholdMeta(c.env.DB);
  if (!meta) {
    return c.json({ empty: true as const }, { headers: noStore() });
  }
  return c.json(
    {
      empty: false as const,
      updatedAt: meta.updatedAt,
      lastClientId: meta.lastClientId,
      byteLength: meta.byteLength,
    },
    { headers: noStore() },
  );
});

app.get("/api/household", async (c) => {
  const payload = await getHouseholdPayload(c.env.DB);
  if (!payload) {
    return c.json({ empty: true as const }, { headers: noStore() });
  }
  return new Response(payload, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      ...noStore(),
    },
  });
});

app.put("/api/household", async (c) => {
  // Require Content-Length so chunked oversized bodies cannot skip the early cap.
  const lengthRaw = c.req.header("content-length");
  if (lengthRaw == null || lengthRaw.trim() === "") {
    return c.json({ error: "Content-Length required" }, 411);
  }
  const lengthHeader = Number(lengthRaw);
  if (!Number.isFinite(lengthHeader) || lengthHeader <= 0) {
    return c.json({ error: "Content-Length required" }, 411);
  }
  if (lengthHeader > HOUSEHOLD_MAX_BYTES) {
    return c.json({ error: "Payload too large" }, 413);
  }
  const text = await c.req.text();
  if (text.length > HOUSEHOLD_MAX_BYTES) {
    return c.json({ error: "Payload too large" }, 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const envelope = parseEnvelope(parsed);
  if (!envelope) return c.json({ error: "Invalid envelope" }, 400);

  // Optimistic lock against the stored clock only — the columns query avoids
  // reading and re-parsing up to 1.8 MB of ciphertext on every save (Worker CPU).
  const existing = await getHouseholdMeta(c.env.DB);
  if (existing) {
    const ifMatch = c.req.header("If-Match");
    if (!ifMatch || ifMatch === "*" || ifMatch !== existing.updatedAt) {
      return c.json(
        { error: "Conflict", updatedAt: existing.updatedAt },
        409,
      );
    }
  }

  await putHouseholdPayload(c.env.DB, envelope, text.length);
  return c.json({ ok: true, updatedAt: envelope.updatedAt }, { headers: noStore() });
});

app.all("/api/portfolio", (c) => c.json({ error: "Gone" }, 404));
/** Dev-only Vite disk APIs — never present on the production Worker. */
app.all("/api/local-store", (c) => c.json({ error: "Gone" }, 404));
app.all("/api/activity-log", (c) => c.json({ error: "Gone" }, 404));

// ── Phone notifications (Web Push) ───────────────────────────────────────

/** Public VAPID key for `pushManager.subscribe` — 503 until the secret exists. */
app.get("/api/push/key", (c) => {
  const keys = parseVapidSecret(c.env.VAPID_PRIVATE_JWK);
  if (!keys) return c.json({ error: "Notifications not configured" }, 503, noStore());
  return c.json({ publicKey: keys.publicKey }, 200, noStore());
});

app.get("/api/push/status", async (c) => {
  const endpoint = c.req.query("endpoint") ?? "";
  const [devices, subscribed] = await Promise.all([
    countPushSubscriptions(c.env.DB),
    endpoint ? hasPushSubscription(c.env.DB, endpoint) : Promise.resolve(false),
  ]);
  return c.json(
    {
      configured: !!parseVapidSecret(c.env.VAPID_PRIVATE_JWK),
      subscribed,
      devices,
    },
    200,
    noStore(),
  );
});

app.put("/api/push/subscription", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400, noStore());
  }
  const sub = parseSubscription((body as { subscription?: unknown })?.subscription);
  if (!sub) return c.json({ error: "Invalid subscription" }, 400, noStore());
  await savePushSubscription(c.env.DB, sub);
  return c.json({ ok: true }, 200, noStore());
});

app.delete("/api/push/subscription", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400, noStore());
  }
  const endpoint = (body as { endpoint?: unknown })?.endpoint;
  if (typeof endpoint !== "string" || endpoint.length > 1024) {
    return c.json({ error: "endpoint required" }, 400, noStore());
  }
  await deletePushSubscription(c.env.DB, endpoint);
  return c.json({ ok: true }, 200, noStore());
});

/** Test notification to the calling device only. */
app.post("/api/push/test", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400, noStore());
  }
  const sub = parseSubscription((body as { subscription?: unknown })?.subscription);
  const keys = parseVapidSecret(c.env.VAPID_PRIVATE_JWK);
  if (!sub) return c.json({ error: "Invalid subscription" }, 400, noStore());
  if (!keys) return c.json({ error: "Notifications not configured" }, 503, noStore());
  const res = await sendWebPush(
    sub,
    {
      title: "Wealth OS alerts are on",
      body: "Price moves on your holdings and watchlist will show up here. Tap to see recent alerts.",
      url: "/markets/alerts",
      tag: "test",
    },
    keys,
    PUSH_SUBJECT,
  );
  if (!res.ok && res.gone) await deletePushSubscription(c.env.DB, sub.endpoint);
  return c.json({ ok: res.ok, status: res.status }, res.ok ? 200 : 502, noStore());
});

/**
 * One cron trigger (`*\/5 7-20,22-23 * * 1-5`, UTC) does two jobs:
 * - 07:00–20:00 on the hour — Market scan check: a share joining the list, or
 *   a holding whose momentum faded to the bottom 30%, is recorded and pushed to
 *   subscribed phones; then the watchdog warns once if the desktop scan has
 *   missed two weeknights.
 * - 22:00–23:55 — nightly daily-tape refresh, your own price rules (listed on
 *   the Alerts page and pushed when they fire), then the weekly read of
 *   refreshed holdings (shown on the site).
 */
export function cronJobFor(scheduledTime: number): "scout" | "tape" | null {
  const d = new Date(scheduledTime);
  const hour = d.getUTCHours();
  if (hour >= 22) return "tape";
  if (hour >= 7 && hour <= 20 && d.getUTCMinutes() < 5) return "scout";
  return null;
}

export default {
  fetch: app.fetch,
  async scheduled(
    event: ScheduledEvent,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const job = cronJobFor(event.scheduledTime);
    if (job === "scout") {
      ctx.waitUntil(
        runScanChangeCheck(env)
          // A failed scan check must not stop the watchdog.
          .catch(() => undefined)
          .then(() => runScanWatchdog(env, new Date(event.scheduledTime)))
          .then(() => undefined),
      );
      return;
    }
    if (job === "tape") {
      ctx.waitUntil(
        runTapeCronWithAlerts(env.DB, TAPE_CRON_BATCH, (symbols) =>
          evaluateAlertsForSymbols(env.DB, symbols).then(async (r) => {
            // A failed push must not stop the holdings read.
            await pushRuleAlerts(env, r.fired).catch(() => undefined);
            return r;
          }),
        )
          .then((tape) => updateHeldWeekly(env.DB, tape.series))
          .then(() => undefined),
      );
    }
  },
};

/** Re-export the Hono app for vitest (`app.request`). */
export { app };

function noStore(): Record<string, string> {
  return { "Cache-Control": "no-store, private" };
}

const API_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

function applyApiHeaders(headers: Headers): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Content-Security-Policy", API_CSP);
  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains; preload",
  );
}

/** URL-only key — do not vary on Access cookies (quotes are not household data). */
function cacheKey(request: Request): Request {
  return new Request(request.url, { method: "GET" });
}

/**
 * Browser copy: `private` so no shared cache outside this Worker may serve it.
 * The Cache API entry itself is written as `public` (see cachePut) because the
 * Cache API silently drops `private`/`no-store` responses — with `private` the
 * quote cache never stored anything and every hit paid Yahoo subrequests + CPU.
 * Reads still happen inside the handler, i.e. only after the Access check.
 */
function browserCacheControl(ttlSec: number): string {
  return `private, max-age=${ttlSec}`;
}

async function cacheMatch(
  request: Request,
  ttlSec: number,
): Promise<Response | null> {
  try {
    const hit = await caches.default.match(cacheKey(request));
    if (!hit) return null;
    // Clone so applyApiHeaders cannot mutate the stored Cache API entry.
    const res = new Response(hit.body, hit);
    res.headers.set("Cache-Control", browserCacheControl(ttlSec));
    return res;
  } catch {
    return null;
  }
}

async function cachePut(
  c: { executionCtx: { waitUntil: (p: Promise<unknown>) => void } },
  request: Request,
  body: unknown,
  ttlSec: number,
): Promise<Response> {
  const json = JSON.stringify(body);
  const res = new Response(json, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": browserCacheControl(ttlSec),
    },
  });
  try {
    const stored = new Response(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${ttlSec}`,
      },
    });
    c.executionCtx.waitUntil(caches.default.put(cacheKey(request), stored));
  } catch {
    /* cache optional */
  }
  return res;
}
