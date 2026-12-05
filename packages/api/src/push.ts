/**
 * Phone notifications: device subscriptions, and what is pushed to every
 * subscribed device — Market scan changes (a share joining the list, a
 * holding whose momentum faded to the bottom 30%), your own price rules when
 * they fire overnight, and a warning when the home computer's nightly scan
 * has gone stale. Symbols, dates and public scan figures only — never amounts.
 */

import { expandScoutCandle, type ScoutCandleScan } from "./candleScan";
import { momentumStatus, scanIsStale, todaysList } from "@investment-tracker/engine";
import {
  isAllowedPushEndpoint,
  parseVapidSecret,
  sendWebPush,
  type PushMessage,
  type PushSubscriptionKeys,
} from "./webPush";

/** VAPID `sub` — an https URL so no personal email reaches Apple / Google. */
export const PUSH_SUBJECT = "https://finances.example.com";
/** Phones + desktops for two people; old ones fall off first. */
const MAX_SUBSCRIPTIONS = 10;
/** Drop a device after this many failed sends in a row. */
const MAX_FAILS = 8;

type PushEnv = { DB: D1Database; VAPID_PRIVATE_JWK?: string };

// ── subscriptions ────────────────────────────────────────────────────────

export function parseSubscription(raw: unknown): PushSubscriptionKeys | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof o.endpoint === "string" ? o.endpoint : "";
  const p256dh = typeof o.keys?.p256dh === "string" ? o.keys.p256dh : "";
  const auth = typeof o.keys?.auth === "string" ? o.keys.auth : "";
  if (endpoint.length > 1024 || !isAllowedPushEndpoint(endpoint)) return null;
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh)) return null;
  if (!/^[A-Za-z0-9_-]{16,44}$/.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

export async function savePushSubscription(
  db: D1Database,
  sub: PushSubscriptionKeys,
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at, last_ok_at, fail_count)
       VALUES (?, ?, ?, ?, NULL, 0)
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh, auth = excluded.auth, fail_count = 0`,
    )
    .bind(sub.endpoint, sub.p256dh, sub.auth, now)
    .run();
  await db
    .prepare(
      `DELETE FROM push_subscriptions WHERE endpoint NOT IN (
         SELECT endpoint FROM push_subscriptions ORDER BY created_at DESC LIMIT ?
       )`,
    )
    .bind(MAX_SUBSCRIPTIONS)
    .run();
}

export async function deletePushSubscription(
  db: D1Database,
  endpoint: string,
): Promise<void> {
  await db.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).bind(endpoint).run();
}

async function listSubscriptions(db: D1Database): Promise<PushSubscriptionKeys[]> {
  const rows = await db
    .prepare(`SELECT endpoint, p256dh, auth FROM push_subscriptions`)
    .all<PushSubscriptionKeys>();
  return rows.results ?? [];
}

export async function hasPushSubscription(
  db: D1Database,
  endpoint: string,
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 AS ok FROM push_subscriptions WHERE endpoint = ?`)
    .bind(endpoint)
    .first<{ ok: number }>();
  return !!row;
}

export async function countPushSubscriptions(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM push_subscriptions`)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

// ── Market scan changes (pure) ──────────────────────────────────────────

/** The scanner lab scenario whose live list the site shows. */
const LIST_SCENARIO = "mom10";
/** Stored once the first run has recorded today's state without pushing it. */
const SEEDED = "seeded";
/** A faded holding can fire again only after climbing back above this share of the ranking. */
const RECOVERED_SHARE = 0.6;

type ScanChange =
  | { kind: "joined"; symbol: string; rank: number | null; pool: number; score: number | null }
  | { kind: "faded"; symbol: string; rank: number; pool: number; proven: boolean };

type ScanDiff = {
  fire: ScanChange[];
  /** Keys to store as notified (fired now, or recorded silently on the first run). */
  remember: string[];
  /** Keys to forget so a fresh change fires again. */
  forget: string[];
};

const joinedKey = (s: string) => `list:${s}`;
const fadedKey = (s: string) => `faded:${s}`;

/**
 * What changed in the Market scan since the last check: shares you do not
 * hold that joined the list, and holdings whose momentum faded to the bottom
 * 30% (the tested "momentum faded" exit). Each fires once: again only after
 * the share leaves the list, or climbs back above the bottom 40%. The first
 * run records today's state without pushing, so switching this on does not
 * send the whole list. A held share missing from the ranking keeps its state.
 */
export function pickScanChanges(
  scan: ScoutCandleScan | null,
  heldSymbols: ReadonlySet<string>,
  notified: ReadonlySet<string>,
): ScanDiff {
  const rank = scan?.rank;
  if (!scan || !rank || rank.rows.length === 0) return { fire: [], remember: [], forget: [] };
  const bySymbol = new Map(rank.rows.map((r) => [r.symbol.toUpperCase(), r]));
  const list = todaysList(scan.lab?.scenarios.find((s) => s.id === LIST_SCENARIO)?.live?.holdings, rank.rows);
  const onList = new Set(list);
  const fire: ScanChange[] = [];
  const remember: string[] = [];

  const joined: ScanChange[] = [];
  for (const symbol of list) {
    if (notified.has(joinedKey(symbol))) continue;
    remember.push(joinedKey(symbol));
    if (heldSymbols.has(symbol)) continue;
    const row = bySymbol.get(symbol);
    const score = row?.situation ? (rank.conviction[row.situation]?.score ?? null) : null;
    joined.push({ kind: "joined", symbol, rank: row?.rank ?? null, pool: rank.pool, score });
  }
  // Highest conviction first.
  joined.sort((a, b) => (b.kind === "joined" ? (b.score ?? -1) : 0) - (a.kind === "joined" ? (a.score ?? -1) : 0));
  fire.push(...joined);

  for (const symbol of [...heldSymbols].sort()) {
    const row = bySymbol.get(symbol);
    if (!row || notified.has(fadedKey(symbol)) || momentumStatus(row.rank, rank.pool) !== "faded") continue;
    remember.push(fadedKey(symbol));
    fire.push({ kind: "faded", symbol, rank: row.rank, pool: rank.pool, proven: rank.rankExit?.proven === true });
  }

  const forget = [...notified].filter((key) => {
    if (key.startsWith("list:")) return !onList.has(key.slice(5));
    if (key.startsWith("faded:")) {
      const symbol = key.slice(6);
      if (!heldSymbols.has(symbol)) return true;
      const row = bySymbol.get(symbol);
      return !!row && rank.pool > 0 && row.rank / rank.pool <= RECOVERED_SHARE;
    }
    return false;
  });

  if (!notified.has(SEEDED)) return { fire: [], remember: [...remember, SEEDED], forget };
  return { fire, remember, forget };
}

function ofPool(rank: number | null, pool: number): string | null {
  return rank != null ? `rank ${rank} of ${pool.toLocaleString("en-GB")}` : null;
}

function sellVerdict(proven: boolean): string {
  return proven ? "proven to work" : "not statistically proven to work";
}

function scanChangeAlertText(c: ScanChange, asOf: string): string {
  if (c.kind === "joined") {
    const facts = [ofPool(c.rank, c.pool), c.score != null ? `conviction ${c.score}` : null, `scan ${asOf}`]
      .filter(Boolean)
      .join(", ");
    return `${c.symbol} joined the Market scan list (${facts}). A candidate to check, not advice.`;
  }
  return (
    `${c.symbol}: momentum faded to the bottom 30% (${ofPool(c.rank, c.pool)}, scan ${asOf}). ` +
    `Selling on this alone is ${sellVerdict(c.proven)}. Not an instruction to sell.`
  );
}

/** One notification per run: a single change opens its share, several open Ideas. */
export function composeScanChangesPush(changes: ScanChange[]): PushMessage | null {
  if (changes.length === 0) return null;
  if (changes.length === 1) {
    const c = changes[0]!;
    const url = `/markets/holding/${encodeURIComponent(c.symbol)}`;
    if (c.kind === "joined") {
      const facts = [ofPool(c.rank, c.pool), c.score != null ? `conviction ${c.score}` : null].filter(Boolean).join(" · ");
      return {
        title: `${c.symbol} joined the Market scan`,
        body: `${facts ? `${facts[0]!.toUpperCase()}${facts.slice(1)}. ` : ""}A candidate to check, not advice.`,
        url,
        tag: `scan-${c.symbol}`,
      };
    }
    return {
      title: `${c.symbol}: momentum faded`,
      body: `Holding · ${ofPool(c.rank, c.pool)}, now in the bottom 30%. Selling on this alone is ${sellVerdict(c.proven)}.`,
      url,
      tag: `scan-${c.symbol}`,
    };
  }
  const joined = changes.filter((c) => c.kind === "joined").map((c) => c.symbol);
  const faded = changes.filter((c) => c.kind === "faded").map((c) => c.symbol);
  const parts = [
    joined.length > 0 ? `Joined: ${joined.join(", ")}` : null,
    faded.length > 0 ? `Momentum faded: ${faded.join(", ")}` : null,
  ].filter(Boolean);
  return {
    title: `Market scan: ${changes.length} changes`,
    body: `${parts.join(" · ")}. Candidates to check, not advice.`,
    url: "/markets/scout",
    tag: "scan-changes",
  };
}

/** Your own price rules that fired overnight, in one notification. */
export function composeRuleAlertsPush(fired: ReadonlyArray<{ symbol: string; message: string }>): PushMessage | null {
  if (fired.length === 0) return null;
  if (fired.length === 1) {
    const a = fired[0]!;
    return {
      title: `${a.symbol}: your alert`,
      body: a.message,
      url: `/markets/holding/${encodeURIComponent(a.symbol)}`,
      tag: `rule-${a.symbol}`,
    };
  }
  const shown = [...new Set(fired.map((a) => a.symbol))];
  return {
    title: `${fired.length} of your alerts fired`,
    body: shown.slice(0, 5).join(" · ") + (shown.length > 5 ? ` · and ${shown.length - 5} more` : ""),
    url: "/markets/alerts",
    tag: "rule-alerts",
  };
}

// ── side effects ─────────────────────────────────────────────────────────

/** Send one message to every subscribed device; prune dead ones. */
async function notifyHousehold(
  env: PushEnv,
  message: PushMessage,
  fetchFn: typeof fetch = fetch,
): Promise<{ sent: number; removed: number; configured: boolean }> {
  const keys = parseVapidSecret(env.VAPID_PRIVATE_JWK);
  if (!keys) return { sent: 0, removed: 0, configured: false };
  const subs = await listSubscriptions(env.DB);
  let sent = 0;
  let removed = 0;
  const now = new Date().toISOString();
  for (const sub of subs) {
    let gone = false;
    let ok = false;
    try {
      const res = await sendWebPush(sub, message, keys, PUSH_SUBJECT, fetchFn);
      ok = res.ok;
      gone = !res.ok && res.gone;
    } catch {
      /* network blip — counts as a failure below */
    }
    if (ok) {
      sent += 1;
      await env.DB
        .prepare(`UPDATE push_subscriptions SET last_ok_at = ?, fail_count = 0 WHERE endpoint = ?`)
        .bind(now, sub.endpoint)
        .run();
    } else if (gone) {
      removed += 1;
      await deletePushSubscription(env.DB, sub.endpoint);
    } else {
      await env.DB
        .prepare(
          `UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE endpoint = ?`,
        )
        .bind(sub.endpoint)
        .run();
      await env.DB
        .prepare(`DELETE FROM push_subscriptions WHERE endpoint = ? AND fail_count >= ?`)
        .bind(sub.endpoint, MAX_FAILS)
        .run();
    }
  }
  return { sent, removed, configured: true };
}

async function heldSymbolSet(db: D1Database): Promise<Set<string>> {
  const rows = await db
    .prepare(`SELECT symbol FROM symbols WHERE source = 'held'`)
    .all<{ symbol: string }>();
  return new Set(
    (rows.results ?? []).map((r) => r.symbol.trim().toUpperCase()).filter(Boolean),
  );
}

async function readScoutCandle(db: D1Database): Promise<ScoutCandleScan | null> {
  const row = await db
    .prepare(`SELECT candle FROM scout_tape_scores WHERE id = 1`)
    .first<{ candle: string | null }>();
  if (!row?.candle) return null;
  try {
    return expandScoutCandle(JSON.parse(row.candle) as unknown);
  } catch {
    return null;
  }
}

/**
 * Cron body: compare the published Market scan with the household's holdings
 * and the last check, list each change on the Alerts page and push it to
 * subscribed devices.
 */
export async function runScanChangeCheck(
  env: PushEnv,
  deps: { fetchFn?: typeof fetch } = {},
): Promise<{ fired: number; sent: number }> {
  const db = env.DB;
  const scan = await readScoutCandle(db);
  if (!scan?.rank) return { fired: 0, sent: 0 };
  const held = await heldSymbolSet(db);
  const notifiedRows = await db.prepare(`SELECT key FROM scan_notified`).all<{ key: string }>();
  const notified = new Set((notifiedRows.results ?? []).map((r) => r.key));

  const { fire, remember, forget } = pickScanChanges(scan, held, notified);
  for (const key of forget) {
    await db.prepare(`DELETE FROM scan_notified WHERE key = ?`).bind(key).run();
  }
  const now = new Date().toISOString();
  const asOf = scan.rank.asOf;
  for (const key of remember) {
    await db
      .prepare(`INSERT OR REPLACE INTO scan_notified (key, as_of, fired_at) VALUES (?, ?, ?)`)
      .bind(key, asOf, now)
      .run();
  }
  if (fire.length === 0) return { fired: 0, sent: 0 };

  for (const c of fire) {
    await db
      .prepare(
        `INSERT INTO alerts (id, symbol, kind, message, fired_at, read_at, rule_id)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        c.symbol,
        c.kind === "joined" ? "scan-joined" : "scan-faded",
        scanChangeAlertText(c, asOf),
        now,
        `scan|${asOf}|${c.kind}|${c.symbol}`,
      )
      .run();
  }
  const sent = await pushIfSubscribed(env, composeScanChangesPush(fire), deps.fetchFn);
  return { fired: fire.length, sent };
}

/** Push your own price rules that just fired (they are already on the Alerts page). */
export async function pushRuleAlerts(
  env: PushEnv,
  fired: ReadonlyArray<{ symbol: string; message: string }>,
  deps: { fetchFn?: typeof fetch } = {},
): Promise<{ sent: number }> {
  return { sent: await pushIfSubscribed(env, composeRuleAlertsPush(fired), deps.fetchFn) };
}

async function pushIfSubscribed(env: PushEnv, message: PushMessage | null, fetchFn?: typeof fetch): Promise<number> {
  if (!message || (await countPushSubscriptions(env.DB)) === 0) return 0;
  return (await notifyHousehold(env, message, fetchFn)).sent;
}

// ── stale-scan watchdog ──────────────────────────────────────────────────

function londonDay(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/London",
  }).format(new Date(iso));
}

/** The warning sent once per stale publish. */
export function composeStaleScanPush(publishedAt: string): PushMessage {
  return {
    title: "Ideas not updated",
    body:
      `The nightly price check last ran ${londonDay(publishedAt)}. The home computer ` +
      "has not run it since, so Ideas and the retirement brief are out of date. " +
      "Holdings alerts still come from the website.",
    url: "/markets/scout",
    tag: "scan-stale",
  };
}

/**
 * Cron body: warn once when the desktop scan has missed two weeknights.
 * Keyed by the publish stamp, so the next stale spell warns again.
 */
export async function runScanWatchdog(
  env: PushEnv,
  now: Date = new Date(),
  deps: { fetchFn?: typeof fetch } = {},
): Promise<{ fired: boolean; sent: number }> {
  const db = env.DB;
  const row = await db
    .prepare(`SELECT updated_at FROM scout_tape_scores WHERE id = 1`)
    .first<{ updated_at: string | null }>();
  const publishedAt = row?.updated_at ?? null;
  if (!publishedAt || !scanIsStale(publishedAt, now)) return { fired: false, sent: 0 };
  const key = `scan-stale|${publishedAt}`;
  const done = await db
    .prepare(`SELECT key FROM watchdog_notified WHERE key = ?`)
    .bind(key)
    .first<{ key: string }>();
  if (done) return { fired: false, sent: 0 };
  const stamp = now.toISOString();
  await db
    .prepare(`INSERT OR IGNORE INTO watchdog_notified (key, fired_at) VALUES (?, ?)`)
    .bind(key, stamp)
    .run();
  const message = composeStaleScanPush(publishedAt);
  await db
    .prepare(
      `INSERT INTO alerts (id, symbol, kind, message, fired_at, read_at, rule_id)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    )
    .bind(crypto.randomUUID(), "SCOUT", "scan-stale", message.body, stamp, key)
    .run();
  const result =
    (await countPushSubscriptions(db)) > 0
      ? await notifyHousehold(env, message, deps.fetchFn)
      : { sent: 0 };
  return { fired: true, sent: result.sent };
}
