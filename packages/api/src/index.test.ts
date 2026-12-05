import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app, type Env } from "./index";
import { resetYahooMemCache } from "./yahoo";

const ORIGIN = "https://finances.example.com";

type Row = {
  payload: string;
  updated_at: string;
  last_client_id: string;
  byte_length: number;
};

/** Minimal D1 stand-in: one row, records which SQL ran. */
function fakeDb(initial: Row | null) {
  let row: Row | null = initial;
  const executed: string[] = [];
  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          executed.push(sql);
          if (!row) return null;
          if (sql.includes("SELECT payload")) {
            return { payload: row.payload } as T;
          }
          return {
            updated_at: row.updated_at,
            last_client_id: row.last_client_id,
            byte_length: row.byte_length,
          } as T;
        },
        async run() {
          executed.push(sql);
          const [payload, updatedAt, clientId, byteLength] = args as [
            string,
            string,
            string,
            number,
          ];
          row = {
            payload,
            updated_at: updatedAt,
            last_client_id: clientId,
            byte_length: byteLength,
          };
          return { success: true };
        },
      };
      return stmt;
    },
  };
  return {
    db: db as unknown as D1Database,
    executed,
    row: () => row,
  };
}

function fakeCaches() {
  const store = new Map<string, Response>();
  const puts: Array<{ url: string; cacheControl: string | null }> = [];
  const cache = {
    async match(req: Request) {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req: Request, res: Response) {
      const cc = res.headers.get("Cache-Control") ?? "";
      puts.push({ url: req.url, cacheControl: cc || null });
      // Mirror Cloudflare: private / no-store responses are silently not stored.
      if (/\b(private|no-store)\b/.test(cc)) return;
      store.set(req.url, res);
    },
  };
  return { caches: { default: cache }, puts, store };
}

function ctx() {
  const waited: Promise<unknown>[] = [];
  return {
    waitUntil: (p: Promise<unknown>) => void waited.push(p),
    passThroughOnException: () => {},
    access: { getIdentity: async () => ({ email: "dev@localhost" }) },
    waited,
  };
}

function envelope(updatedAt: string, clientId = "client-a") {
  return {
    v: 2 as const,
    updatedAt,
    lastClientId: clientId,
    iv: "AAAAAAAAAAAAAAAA",
    ciphertext: "dGVzdA==",
  };
}

function putRequest(body: unknown, ifMatch: string | null): Request {
  const text = JSON.stringify(body);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Content-Length": String(text.length),
    Origin: ORIGIN,
  };
  if (ifMatch != null) headers["If-Match"] = ifMatch;
  return new Request(`${ORIGIN}/api/household`, {
    method: "PUT",
    headers,
    body: text,
  });
}

describe("PUT /api/household optimistic lock", () => {
  const stored: Row = {
    payload: JSON.stringify(envelope("2026-09-01T10:00:00.000Z")),
    updated_at: "2026-09-01T10:00:00.000Z",
    last_client_id: "client-a",
    byte_length: 123,
  };

  it("rejects a stale If-Match with 409 and never reads the ciphertext", async () => {
    const { db, executed } = fakeDb({ ...stored });
    const res = await app.request(
      putRequest(envelope("2026-09-01T10:05:00.000Z", "client-b"), "2026-09-01T09:00:00.000Z"),
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "Conflict",
      updatedAt: "2026-09-01T10:00:00.000Z",
    });
    expect(executed.some((sql) => sql.includes("SELECT payload"))).toBe(false);
    expect(executed.some((sql) => sql.includes("SELECT updated_at"))).toBe(true);
  });

  it("rejects a wildcard If-Match once a blob exists", async () => {
    const { db } = fakeDb({ ...stored });
    const res = await app.request(
      putRequest(envelope("2026-09-01T10:05:00.000Z", "client-b"), "*"),
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(409);
  });

  it("accepts a matching If-Match, stores the row and skips the payload read", async () => {
    const { db, executed, row } = fakeDb({ ...stored });
    const next = envelope("2026-09-01T10:05:00.000Z", "client-b");
    const res = await app.request(
      putRequest(next, "2026-09-01T10:00:00.000Z"),
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, updatedAt: next.updatedAt });
    expect(row()?.updated_at).toBe(next.updatedAt);
    expect(row()?.last_client_id).toBe("client-b");
    expect(JSON.parse(row()!.payload)).toEqual(next);
    expect(executed.some((sql) => sql.includes("SELECT payload"))).toBe(false);
  });

  it("accepts the first write into an empty database with If-Match *", async () => {
    const { db, row } = fakeDb(null);
    const first = envelope("2026-09-01T10:00:00.000Z");
    const res = await app.request(
      putRequest(first, "*"),
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(row()?.updated_at).toBe(first.updatedAt);
  });

  it("refuses cross-origin mutations before touching the database", async () => {
    const { db, executed } = fakeDb({ ...stored });
    const req = putRequest(envelope("2026-09-01T10:05:00.000Z"), "*");
    const headers = new Headers(req.headers);
    headers.set("Origin", "https://evil.example");
    const res = await app.request(
      new Request(req.url, { method: "PUT", headers, body: await req.text() }),
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(403);
    expect(executed).toEqual([]);
  });
});

describe("quote cache (Cache API)", () => {
  const chartBody = JSON.stringify({
    chart: {
      result: [
        { meta: { regularMarketPrice: 101.5, currency: "GBp", symbol: "VWRL.L" } },
      ],
    },
  });
  let fetchSpy: ReturnType<typeof vi.fn>;
  let fake: ReturnType<typeof fakeCaches>;

  beforeEach(() => {
    resetYahooMemCache();
    fake = fakeCaches();
    vi.stubGlobal("caches", fake.caches);
    fetchSpy = vi.fn(async () => new Response(chartBody, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetYahooMemCache();
  });

  it("stores a public copy the Cache API will keep and serves the browser a private one", async () => {
    const c = ctx();
    const res = await app.request(
      `${ORIGIN}/api/quote?symbol=VWRL.L`,
      undefined,
      { DB: fakeDb(null).db } as Env,
      c,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=120");
    await Promise.all(c.waited);
    expect(fake.puts).toHaveLength(1);
    expect(fake.puts[0]!.url).toBe(`${ORIGIN}/api/quote?symbol=VWRL.L`);
    expect(fake.puts[0]!.cacheControl).toBe("public, max-age=120");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("answers a repeat request from the Cache API without another Yahoo subrequest", async () => {
    const env = { DB: fakeDb(null).db } as Env;
    const c1 = ctx();
    await app.request(`${ORIGIN}/api/quote?symbol=VWRL.L`, undefined, env, c1);
    await Promise.all(c1.waited);
    // A fresh isolate has an empty in-memory quote map — only the Cache API can help.
    resetYahooMemCache();
    const res = await app.request(
      `${ORIGIN}/api/quote?symbol=VWRL.L`,
      undefined,
      env,
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ symbol: "VWRL.L", price: 101.5 });
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=120");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // The stored entry must not have been mutated by the security headers pass.
    const stored = fake.store.get(`${ORIGIN}/api/quote?symbol=VWRL.L`);
    expect(stored?.headers.get("Cache-Control")).toBe("public, max-age=120");
    expect(stored?.headers.get("X-Content-Type-Options")).toBeNull();
  });
});

describe("GET /api/history", () => {
  const historyBody = JSON.stringify({
    chart: {
      result: [
        {
          meta: { currency: "GBP", symbol: "ETH-GBP", gmtoffset: 0 },
          timestamp: [1630281600, 1630886400],
          indicators: { quote: [{ close: [2400.5, 2500.25] }] },
        },
      ],
    },
  });
  let fetchSpy: ReturnType<typeof vi.fn>;
  let fake: ReturnType<typeof fakeCaches>;

  beforeEach(() => {
    fake = fakeCaches();
    vi.stubGlobal("caches", fake.caches);
    fetchSpy = vi.fn(async () => new Response(historyBody, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rejects ranges and intervals outside the allowlist before any subrequest", async () => {
    const env = { DB: fakeDb(null).db } as Env;
    for (const q of [
      "symbol=ETH-GBP&range=max&interval=1wk",
      "symbol=ETH-GBP&range=5y&interval=5m",
      "symbol=..%2Fetc&range=5y&interval=1wk",
    ]) {
      const res = await app.request(`${ORIGIN}/api/history?${q}`, undefined, env, ctx());
      expect(res.status).toBe(400);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("accepts daily closes for the equity tape", async () => {
    const c = ctx();
    const url = `${ORIGIN}/api/history?symbol=VWRL.L&range=1y&interval=1d`;
    const res = await app.request(url, undefined, { DB: fakeDb(null).db } as Env, c);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      symbol: "ETH-GBP",
      points: [
        [1630281600, 2400.5],
        [1630886400, 2500.25],
      ],
    });
    const yahooUrl = String((fetchSpy.mock.calls[0] as unknown[])[0]);
    expect(yahooUrl).toContain("interval=1d");
    expect(yahooUrl).toContain("range=1y");
  });

  it("serves compact weekly closes and keeps a public copy for six hours", async () => {
    const c = ctx();
    const url = `${ORIGIN}/api/history?symbol=ETH-GBP&range=5y&interval=1wk`;
    const res = await app.request(url, undefined, { DB: fakeDb(null).db } as Env, c);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      symbol: "ETH-GBP",
      currency: "GBP",
      gmtoffset: 0,
      points: [
        [1630281600, 2400.5],
        [1630886400, 2500.25],
      ],
    });
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=21600");
    await Promise.all(c.waited);
    expect(fake.puts).toEqual([{ url, cacheControl: "public, max-age=21600" }]);

    const again = await app.request(url, undefined, { DB: fakeDb(null).db } as Env, ctx());
    expect(again.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe("hardening", () => {
  it("answers an unexpected failure with a bare 500 and the security headers", async () => {
    // A D1 binding that blows up stands in for any unexpected runtime error.
    const db = {
      prepare() {
        throw new Error("D1_ERROR: table household_state has no column named nope");
      },
    } as unknown as D1Database;
    const res = await app.request(
      `${ORIGIN}/api/household/meta`,
      undefined,
      { DB: db } as Env,
      ctx(),
    );
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toBe(JSON.stringify({ error: "Internal error" }));
    expect(body).not.toContain("D1_ERROR");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
  });

  it("rejects a request with no Access identity and no JWT", async () => {
    const res = await app.request(
      `${ORIGIN}/api/household/key`,
      undefined,
      { DB: fakeDb(null).db, HOUSEHOLD_DEK: "ab".repeat(32) } as Env,
      { waitUntil() {}, passThroughOnException() {} },
    );
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("ab".repeat(32));
    expect(res.headers.get("Cache-Control")).toBeNull();
    expect(res.headers.get("X-Robots-Tag")).toContain("noindex");
  });

  it("hands out a key whose secret carries a trailing Windows newline", async () => {
    const dek = "ab".repeat(32);
    const res = await app.request(
      `${ORIGIN}/api/household/key`,
      undefined,
      { DB: fakeDb(null).db, HOUSEHOLD_DEK: `${dek}\r\n` } as Env,
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ dek });
    expect(res.headers.get("Cache-Control")).toContain("no-store");
  });

  it("still refuses a key that is not 64 hex characters", async () => {
    const res = await app.request(
      `${ORIGIN}/api/household/key`,
      undefined,
      { DB: fakeDb(null).db, HOUSEHOLD_DEK: "not-a-key" } as Env,
      ctx(),
    );
    expect(res.status).toBe(503);
  });

  it("dev-only sync endpoints do not exist on the Worker", async () => {
    for (const path of ["/api/local-store", "/api/activity-log"]) {
      const res = await app.request(`${ORIGIN}${path}`, undefined, { DB: fakeDb(null).db } as Env, ctx());
      expect(res.status).toBe(404);
    }
  });
});
