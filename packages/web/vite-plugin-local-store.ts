/**
 * Vite plugin: shared Live wealth bags on disk (multi-device via same dev server).
 * GET/PUT /api/local-store  →  <monorepo>/data/local-persist/live-store.json
 *
 * PUT merges bags by default so LAN / Tailscale / localhost clients don't wipe
 * each other's keys when a browser has a partial cache.
 */

import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin, PreviewServer, ViteDevServer } from "vite";

const STORE_MAX_BYTES = 8_000_000;
const ACTIVITY_MAX_BYTES = 1_000_000;

/** Localhost, LAN, or Tailscale — never an arbitrary public hostname. */
export function isLocalDevHost(hostHeader: string): boolean {
  const raw = hostHeader.trim().toLowerCase();
  let host = raw;
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    host = end >= 0 ? raw.slice(1, end) : raw;
  } else {
    const colon = raw.lastIndexOf(":");
    if (colon > -1 && /^\d+$/.test(raw.slice(colon + 1))) {
      host = raw.slice(0, colon);
    }
  }
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return true;
  }
  if (host.endsWith(".ts.net") || host.endsWith(".local")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((n) => n > 255)) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function allowLocalStoreRequest(req: Connect.IncomingMessage): boolean {
  const host = String(req.headers.host ?? "");
  if (!isLocalDevHost(host)) return false;
  const method = String(req.method ?? "GET").toUpperCase();
  const isSafe = method === "GET" || method === "HEAD" || method === "OPTIONS";
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.length > 0) {
    try {
      const u = new URL(origin);
      if (!isLocalDevHost(u.host)) return false;
    } catch {
      return false;
    }
    return true;
  }
  // Mutations without Origin are rejected (same rule as the live Worker).
  return isSafe;
}

/** Dev-only /api/news — Yahoo RSS so steelman works without wrangler. */
function attachNewsApi(middlewares: Connect.Server) {
  middlewares.use(async (req, res, next) => {
    const url = req.url ?? "";
    if (!url.startsWith("/api/news")) {
      next();
      return;
    }
    if (!allowLocalStoreRequest(req)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }
    if (String(req.method ?? "GET").toUpperCase() !== "GET") {
      res.statusCode = 405;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }
    try {
      const q = new URL(url, "http://localhost").searchParams
        .get("symbol")
        ?.trim();
      if (!q || !/^[A-Za-z0-9.^_-]{1,12}$/.test(q)) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "symbol required" }));
        return;
      }
      const symbol = q.toUpperCase();
      const feedUrl = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`;
      const upstream = await fetch(feedUrl, {
        headers: {
          "User-Agent": "wealth-os/1.0 (household news digest)",
          Accept: "application/rss+xml, application/xml, text/xml, */*",
        },
      });
      let items: Array<{ title: string; url: string; publishedAt: string }> =
        [];
      if (upstream.ok) {
        const xml = (await upstream.text()).slice(0, 48_000);
        items = parseRssItems(xml).slice(0, 8);
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "private, max-age=60");
      res.end(
        JSON.stringify({
          symbol,
          items,
          asOf: new Date().toISOString(),
          unavailable: items.length === 0,
        }),
      );
    } catch {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          symbol: "",
          items: [],
          asOf: new Date().toISOString(),
          unavailable: true,
        }),
      );
    }
  });
}

function parseRssItems(
  xml: string,
): Array<{ title: string; url: string; publishedAt: string }> {
  const items: Array<{ title: string; url: string; publishedAt: string }> = [];
  for (const chunk of xml.split("<item>").slice(1)) {
    const titleRaw = chunk.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const link = chunk.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1];
    const pubDate = chunk.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1];
    if (!titleRaw || !link) continue;
    const title = titleRaw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    items.push({
      title,
      url: link.trim(),
      publishedAt: pubDate
        ? new Date(pubDate.trim()).toISOString()
        : new Date().toISOString(),
    });
  }
  return items;
}

type StoreFile = {
  version: 1;
  updatedAt: string;
  path: string;
  bags: Record<string, string>;
  /** Last client id that wrote (debug / Settings) */
  lastClientId?: string;
};

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readBody(
  req: Connect.IncomingMessage,
  maxBytes: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c) => {
      const buf = Buffer.from(c);
      size += buf.length;
      if (size > maxBytes) {
        const err = new Error("Payload too large") as Error & {
          statusCode?: number;
        };
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function readStore(storePath: string): StoreFile {
  if (!fs.existsSync(storePath)) {
    return {
      version: 1,
      updatedAt: new Date(0).toISOString(),
      path: storePath,
      bags: {},
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath, "utf8")) as StoreFile;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date(0).toISOString(),
      path: storePath,
      bags: parsed.bags ?? {},
      lastClientId: parsed.lastClientId,
    };
  } catch {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      path: storePath,
      bags: {},
    };
  }
}

function writeStore(storePath: string, file: StoreFile) {
  const tmp = storePath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(file, null, 2), "utf8");
  fs.renameSync(tmp, storePath);
}

const LIST_FIELDS = [
  "watchlist",
  "notes",
  "dismissals",
  "rows",
  "items",
  "positions",
  "series",
  "overrides",
  "snapshots",
  "accounts",
  "transactions",
  "custom",
  "learned",
  "properties",
  "liabilities",
  "grants",
  "holdings",
  "months",
  "views",
  "lines",
] as const;

function unionRows(a: unknown, b: unknown, idField: string): unknown[] {
  const map = new Map<string, Record<string, unknown>>();
  for (const row of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const id = String(rec[idField] ?? rec.key ?? rec.month ?? "");
    if (!id) continue;
    const prev = map.get(id);
    const prevTs = typeof prev?.updatedAt === "string" ? Date.parse(prev.updatedAt) : 0;
    const nextTs = typeof rec.updatedAt === "string" ? Date.parse(rec.updatedAt) : 0;
    if (!prev || nextTs >= prevTs) map.set(id, rec);
  }
  return [...map.values()];
}

/** Same idea as mergeBagValue — a newer empty watchlist must not wipe the disk bag. */
function mergeBagJson(existingVal: string, incomingVal: string): string {
  try {
    const a = JSON.parse(existingVal) as Record<string, unknown>;
    const b = JSON.parse(incomingVal) as Record<string, unknown>;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") {
      return incomingVal;
    }
    const aTs = Date.parse(String(a.updatedAt ?? a.importedAt ?? "")) || 0;
    const bTs = Date.parse(String(b.updatedAt ?? b.importedAt ?? "")) || 0;
    const newer = bTs >= aTs ? b : a;
    const older = newer === b ? a : b;
    const out: Record<string, unknown> = { ...older, ...newer };
    for (const field of LIST_FIELDS) {
      if (field in a || field in b) {
        const idField =
          field === "overrides" ? "key" : field === "months" ? "month" : "id";
        out[field] = unionRows(a[field], b[field], idField);
      }
    }
    return JSON.stringify(out);
  } catch {
    return incomingVal;
  }
}

function attachLocalStoreApi(
  middlewares: Connect.Server,
  storePath: string,
  storeDir: string,
) {
  middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith("/api/local-store")) {
      next();
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (!allowLocalStoreRequest(req)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      ensureDir(storeDir);

      if (req.method === "GET" || req.method === "HEAD") {
        const parsed = readStore(storePath);
        const empty = Object.keys(parsed.bags).length === 0;
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        res.end(JSON.stringify({ ...parsed, empty }));
        return;
      }

      if (req.method === "PUT" || req.method === "POST") {
        const body = await readBody(req, STORE_MAX_BYTES);
        const incoming = JSON.parse(body) as {
          bags?: Record<string, string>;
          deletedKeys?: string[];
          /** merge (default) keeps other clients' keys; replace overwrites whole map */
          mode?: "merge" | "replace";
          clientId?: string;
        };
        const mode = incoming.mode ?? "merge";
        const existing = readStore(storePath);
        let bags: Record<string, string>;

        if (mode === "replace") {
          bags = { ...(incoming.bags ?? {}) };
        } else {
          bags = { ...(existing.bags ?? {}) };
          for (const [k, v] of Object.entries(incoming.bags ?? {})) {
            const prev = bags[k];
            bags[k] = prev ? mergeBagJson(prev, v) : v;
          }
          for (const k of incoming.deletedKeys ?? []) {
            delete bags[k];
          }
        }

        const file: StoreFile = {
          version: 1,
          updatedAt: new Date().toISOString(),
          path: storePath,
          bags,
          lastClientId: incoming.clientId ?? existing.lastClientId,
        };
        writeStore(storePath, file);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(file));
        return;
      }

      res.statusCode = 405;
      res.end("Method not allowed");
    } catch (e) {
      const status =
        e instanceof Error && "statusCode" in e && typeof e.statusCode === "number"
          ? e.statusCode
          : 500;
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: e instanceof Error ? e.message : "local-store error",
        }),
      );
    }
  });
}

type ActivityFile = {
  version: 1;
  updatedAt: string;
  path: string;
  events: Array<Record<string, unknown>>;
};

const ACTIVITY_MAX = 8_000;

function readActivity(filePath: string): ActivityFile {
  if (!fs.existsSync(filePath)) {
    return {
      version: 1,
      updatedAt: new Date(0).toISOString(),
      path: filePath,
      events: [],
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as ActivityFile;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date(0).toISOString(),
      path: filePath,
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      path: filePath,
      events: [],
    };
  }
}

function attachActivityLogApi(
  middlewares: Connect.Server,
  filePath: string,
  storeDir: string,
) {
  middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith("/api/activity-log")) {
      next();
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (!allowLocalStoreRequest(req)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      ensureDir(storeDir);

      if (req.method === "GET" || req.method === "HEAD") {
        const parsed = readActivity(filePath);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        res.end(JSON.stringify(parsed));
        return;
      }

      if (req.method === "POST") {
        const body = await readBody(req, ACTIVITY_MAX_BYTES);
        const incoming = JSON.parse(body) as {
          events?: Array<Record<string, unknown>>;
          replace?: boolean;
        };
        const next = incoming.events ?? [];
        let events: Array<Record<string, unknown>>;
        if (incoming.replace) {
          events = next;
        } else {
          const existing = readActivity(filePath).events;
          const seen = new Set(
            existing.map((e) => (typeof e.id === "string" ? e.id : "")),
          );
          events = existing.slice();
          for (const ev of next) {
            const id = typeof ev.id === "string" ? ev.id : "";
            if (!id || seen.has(id)) continue;
            events.push(ev);
            seen.add(id);
          }
        }
        events.sort((a, b) => {
          const ta = typeof a.t === "number" ? a.t : 0;
          const tb = typeof b.t === "number" ? b.t : 0;
          return ta - tb;
        });
        if (events.length > ACTIVITY_MAX) {
          events = events.slice(events.length - ACTIVITY_MAX);
        }
        const file: ActivityFile = {
          version: 1,
          updatedAt: new Date().toISOString(),
          path: filePath,
          events,
        };
        const tmp = filePath + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(file), "utf8");
        fs.renameSync(tmp, filePath);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true, count: events.length }));
        return;
      }

      res.statusCode = 405;
      res.end("Method not allowed");
    } catch (e) {
      const status =
        e instanceof Error && "statusCode" in e && typeof e.statusCode === "number"
          ? e.statusCode
          : 500;
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: e instanceof Error ? e.message : "activity-log error",
        }),
      );
    }
  });
}


/** Dev-only /api/coach — clear JSON error (Worker not running in Vite). */
function attachCoachApi(middlewares: Connect.Server) {
  middlewares.use(async (req, res, next) => {
    const url = req.url ?? "";
    if (!url.startsWith("/api/coach")) {
      next();
      return;
    }
    if (!allowLocalStoreRequest(req)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, error: "Forbidden" }));
      return;
    }
    if (String(req.method ?? "GET").toUpperCase() !== "POST") {
      res.statusCode = 405;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
      return;
    }
    await new Promise<void>((resolve) => {
      req.on("data", () => {});
      req.on("end", () => resolve());
      req.on("error", () => resolve());
    });
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: false,
        error:
          "Coach needs the live Worker — open finances.example.com, or check AI provider in Settings",
      }),
    );
  });
}

export function localStorePlugin(monorepoRoot: string): Plugin {
  const storeDir = path.join(monorepoRoot, "data", "local-persist");
  const storePath = path.join(storeDir, "live-store.json");
  const activityPath = path.join(storeDir, "activity-log.json");

  const configure = (server: ViteDevServer | PreviewServer) => {
    attachLocalStoreApi(server.middlewares, storePath, storeDir);
    attachActivityLogApi(server.middlewares, activityPath, storeDir);
    attachNewsApi(server.middlewares);
    attachCoachApi(server.middlewares);
    console.log(`\n  💾 Shared Live store (all devices): ${storePath}\n`);
  };

  return {
    name: "wealth-os-local-store",
    configureServer(server) {
      configure(server);
    },
    configurePreviewServer(server) {
      configure(server);
    },
  };
}
