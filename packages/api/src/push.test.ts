import { describe, expect, it, vi } from "vitest";
import { expandScoutCandle, type ScoutCandleScan } from "./candleScan";
import {
  composeRuleAlertsPush,
  composeScanChangesPush,
  parseSubscription,
  pickScanChanges,
  pushRuleAlerts,
  runScanChangeCheck,
  runScanWatchdog,
} from "./push";
import { cronJobFor } from "./index";

const UA_PUBLIC =
  "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

/** A published candle column with a Market scan ranking (pool 100) and the lab's live list. */
function rankedCandle(
  rows: Array<[string, number, string?]>,
  opts: { list?: string[]; asOf?: string; exitProven?: boolean } = {},
): string {
  return JSON.stringify({
    asOf: opts.asOf ?? "2026-11-27",
    scanned: 1132,
    rows: [["SPY", "t", 50, 0.02, 0.01, 1, 0, 0]],
    rk: {
      d: opts.asOf ?? "2026-11-27",
      n: 100,
      ev: [1, 0.08, 0.045, 24, 35, 0.03, 0.06],
      cv: { "top1/v2/high": [72, 0.06, 0.2, 0.4, 128, 0.1], "top3/v1/dip": [58, 0.03, 0.1, 0.45, 300, 0.05] },
      xr: [-0.005, -0.4, 1682, opts.exitProven ? 1 : 0],
      r: rows.map(([s, rank, situation]) => [s, rank, 0.5, 0.1, 0.3, 0.05, situation ?? null]),
    },
    ...(opts.list
      ? {
          lab: {
            asOf: "2026-11-27T06:00:00Z",
            rule: "r",
            scenarios: [
              {
                id: "mom10",
                version: 1,
                name: "Momentum top 10",
                hypothesis: "h",
                rules: "r",
                control: false,
                live: { since: "2026-11-25", sessions: 3, verdict: "Too early", holdings: opts.list, curve: [] },
              },
            ],
          },
        }
      : {}),
  });
}

const scanOf = (json: string): ScoutCandleScan => expandScoutCandle(JSON.parse(json))!;

describe("pickScanChanges", () => {
  const seeded = new Set(["seeded"]);

  it("records today's state silently on the first run", () => {
    const scan = scanOf(rankedCandle([["NVDA", 1, "top1/v2/high"], ["TSLA", 80]], { list: ["NVDA"] }));
    const diff = pickScanChanges(scan, new Set(["TSLA"]), new Set());
    expect(diff.fire).toEqual([]);
    expect(diff.remember.sort()).toEqual(["faded:TSLA", "list:NVDA", "seeded"]);
  });

  it("fires shares that joined the list, highest conviction first, but not ones you hold", () => {
    const scan = scanOf(
      rankedCandle([["NVDA", 1, "top1/v2/high"], ["AVGO", 3, "top3/v1/dip"], ["MU", 2]], { list: ["AVGO", "NVDA", "MU"] }),
    );
    const diff = pickScanChanges(scan, new Set(["MU"]), seeded);
    expect(diff.fire.map((c) => [c.kind, c.symbol])).toEqual([
      ["joined", "NVDA"],
      ["joined", "AVGO"],
    ]);
    expect(diff.remember).toContain("list:MU");
  });

  it("uses the top 10 of the ranking when the lab has no list", () => {
    const scan = scanOf(rankedCandle([["NVDA", 1], ["AMD", 11]]));
    expect(pickScanChanges(scan, new Set(), seeded).fire.map((c) => c.symbol)).toEqual(["NVDA"]);
  });

  it("fires a holding that faded to the bottom 30%, once", () => {
    const scan = scanOf(rankedCandle([["TSLA", 75], ["AAPL", 50], ["GOOGL", 20]]));
    const held = new Set(["TSLA", "AAPL", "GOOGL"]);
    const diff = pickScanChanges(scan, held, seeded);
    expect(diff.fire).toEqual([{ kind: "faded", symbol: "TSLA", rank: 75, pool: 100, proven: false }]);
    expect(pickScanChanges(scan, held, new Set([...seeded, "faded:TSLA"])).fire).toEqual([]);
  });

  it("forgets a change once the share leaves the list, recovers clearly, or is sold", () => {
    const notified = new Set([...seeded, "list:NVDA", "faded:TSLA", "faded:AAPL", "faded:META"]);
    const scan = scanOf(rankedCandle([["AMD", 1], ["TSLA", 65], ["AAPL", 55]], { list: ["AMD"] }));
    const diff = pickScanChanges(scan, new Set(["TSLA", "AAPL"]), notified);
    // TSLA at 65% is not yet clear of the line; AAPL at 55% is.
    expect(diff.forget.sort()).toEqual(["faded:AAPL", "faded:META", "list:NVDA"]);
  });

  it("does nothing without a ranking", () => {
    expect(pickScanChanges(null, new Set(["TSLA"]), seeded)).toEqual({ fire: [], remember: [], forget: [] });
  });
});

describe("composeScanChangesPush", () => {
  it("opens the share for a single change", () => {
    const joined = composeScanChangesPush([{ kind: "joined", symbol: "NVDA", rank: 1, pool: 494, score: 72 }]);
    expect(joined).toMatchObject({
      title: "NVDA joined the Market scan",
      body: "Rank 1 of 494 · conviction 72. A candidate to check, not advice.",
      url: "/markets/holding/NVDA",
    });
    const faded = composeScanChangesPush([{ kind: "faded", symbol: "TSLA", rank: 372, pool: 494, proven: false }]);
    expect(faded).toMatchObject({
      title: "TSLA: momentum faded",
      body: "Holding · rank 372 of 494, now in the bottom 30%. Selling on this alone is not statistically proven to work.",
    });
  });

  it("summarises several changes and opens Ideas", () => {
    const msg = composeScanChangesPush([
      { kind: "joined", symbol: "NVDA", rank: 1, pool: 494, score: 72 },
      { kind: "joined", symbol: "AVGO", rank: 4, pool: 494, score: null },
      { kind: "faded", symbol: "TSLA", rank: 372, pool: 494, proven: false },
    ]);
    expect(msg).toMatchObject({
      title: "Market scan: 3 changes",
      body: "Joined: NVDA, AVGO · Momentum faded: TSLA. Candidates to check, not advice.",
      url: "/markets/scout",
    });
  });

  it("sends nothing for no changes", () => {
    expect(composeScanChangesPush([])).toBeNull();
  });
});

describe("composeRuleAlertsPush", () => {
  it("pushes your own rules: one opens the share, several open Alerts", () => {
    expect(composeRuleAlertsPush([{ symbol: "TSLA", message: "TSLA: RSI under 30" }])).toMatchObject({
      title: "TSLA: your alert",
      body: "TSLA: RSI under 30",
      url: "/markets/holding/TSLA",
    });
    expect(
      composeRuleAlertsPush([
        { symbol: "TSLA", message: "a" },
        { symbol: "AMD", message: "b" },
      ]),
    ).toMatchObject({ title: "2 of your alerts fired", body: "TSLA · AMD", url: "/markets/alerts" });
    expect(composeRuleAlertsPush([])).toBeNull();
  });
});

describe("parseSubscription", () => {
  const good = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: UA_PUBLIC, auth: AUTH } };

  it("accepts a browser subscription from a known push service", () => {
    expect(parseSubscription(good)).toEqual({
      endpoint: good.endpoint,
      p256dh: UA_PUBLIC,
      auth: AUTH,
    });
  });

  it("rejects unknown hosts and malformed keys", () => {
    expect(parseSubscription({ ...good, endpoint: "https://evil.example/x" })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: "short", auth: AUTH } })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: UA_PUBLIC, auth: "a b" } })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
});

describe("cronJobFor", () => {
  const at = (h: number, m = 0) => Date.UTC(2026, 10, 16, h, m);
  it("runs the Scout check hourly in the day and the tape job at night", () => {
    expect(cronJobFor(at(7))).toBe("scout");
    expect(cronJobFor(at(14))).toBe("scout");
    expect(cronJobFor(at(14, 35))).toBeNull();
    expect(cronJobFor(at(20))).toBe("scout");
    expect(cronJobFor(at(20, 55))).toBeNull();
    expect(cronJobFor(at(21))).toBeNull();
    expect(cronJobFor(at(22))).toBe("tape");
    expect(cronJobFor(at(23, 55))).toBe("tape");
    expect(cronJobFor(at(6, 55))).toBeNull();
  });
});

type FakeState = {
  subs: Array<{ endpoint: string; p256dh: string; auth: string }>;
  candle: string | null;
  held: string[];
  notified: Set<string>;
  alerts: Array<{ symbol: string; kind: string; message: string }>;
  /** held_weekly rows (D1 column names). */
  heldWeekly?: Array<Record<string, unknown>>;
  /** scout_tape_scores.updated_at for the watchdog. */
  publishedAt?: string | null;
  watchdog?: Set<string>;
};

/** In-memory stand-in for the D1 statements the push jobs issue. */
function fakeDb(state: FakeState) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          if (sql.includes("COUNT(*) AS n FROM push_subscriptions")) return { n: state.subs.length } as T;
          if (sql.includes("SELECT candle FROM scout_tape_scores")) return { candle: state.candle } as T;
          if (sql.includes("SELECT updated_at FROM scout_tape_scores")) {
            return { updated_at: state.publishedAt ?? null } as T;
          }
          if (sql.includes("FROM watchdog_notified")) {
            return (state.watchdog?.has(String(args[0])) ? { key: args[0] } : null) as T | null;
          }
          throw new Error(`unexpected first: ${sql}`);
        },
        async all<T>(): Promise<{ results: T[] }> {
          if (sql.includes("FROM held_weekly")) return { results: (state.heldWeekly ?? []) as T[] };
          if (sql.includes("FROM symbols")) return { results: state.held.map((symbol) => ({ symbol })) as T[] };
          if (sql.includes("FROM scan_notified")) {
            return { results: [...state.notified].map((key) => ({ key })) as T[] };
          }
          if (sql.includes("FROM push_subscriptions")) return { results: state.subs as T[] };
          throw new Error(`unexpected all: ${sql}`);
        },
        async run() {
          if (sql.includes("INTO watchdog_notified")) (state.watchdog ??= new Set()).add(String(args[0]));
          else if (sql.includes("INTO scan_notified")) state.notified.add(String(args[0]));
          else if (sql.includes("DELETE FROM scan_notified")) state.notified.delete(String(args[0]));
          else if (sql.includes("INSERT INTO alerts")) {
            state.alerts.push({ symbol: String(args[1]), kind: String(args[2]), message: String(args[3]) });
          }
          return { success: true, meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

async function vapidSecret(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
}

describe("runScanChangeCheck", () => {
  it("does nothing until a ranking is published", async () => {
    const state: FakeState = { subs: [], candle: null, held: ["TSLA"], notified: new Set(), alerts: [] };
    expect(await runScanChangeCheck({ DB: fakeDb(state) })).toEqual({ fired: 0, sent: 0 });
  });

  it("seeds silently, then lists and pushes each new change once", async () => {
    const state: FakeState = {
      subs: [{ endpoint: "https://web.push.apple.com/abc", p256dh: UA_PUBLIC, auth: AUTH }],
      candle: rankedCandle([["NVDA", 1, "top1/v2/high"], ["TSLA", 40]], { list: ["NVDA"] }),
      held: ["TSLA"],
      notified: new Set(),
      alerts: [],
    };
    const fetchFn = vi.fn(async () => new Response(null, { status: 201 }));
    const env = { DB: fakeDb(state), VAPID_PRIVATE_JWK: await vapidSecret() };
    const deps = { fetchFn: fetchFn as unknown as typeof fetch };

    expect(await runScanChangeCheck(env, deps)).toEqual({ fired: 0, sent: 0 });
    expect(state.notified).toEqual(new Set(["seeded", "list:NVDA"]));

    // Next night AVGO joins and TSLA fades.
    state.candle = rankedCandle([["NVDA", 1, "top1/v2/high"], ["AVGO", 2, "top3/v1/dip"], ["TSLA", 80]], {
      list: ["NVDA", "AVGO"],
      asOf: "2026-11-28",
    });
    expect(await runScanChangeCheck(env, deps)).toEqual({ fired: 2, sent: 1 });
    expect(state.alerts).toEqual([
      {
        symbol: "AVGO",
        kind: "scan-joined",
        message: "AVGO joined the Market scan list (rank 2 of 100, conviction 58, scan 2026-11-28). A candidate to check, not advice.",
      },
      {
        symbol: "TSLA",
        kind: "scan-faded",
        message:
          "TSLA: momentum faded to the bottom 30% (rank 80 of 100, scan 2026-11-28). Selling on this alone is not statistically proven to work. Not an instruction to sell.",
      },
    ]);

    // An hour later, same scan: nothing new.
    expect(await runScanChangeCheck(env, deps)).toEqual({ fired: 0, sent: 0 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("still lists a change when no device is subscribed", async () => {
    const state: FakeState = {
      subs: [],
      candle: rankedCandle([["TSLA", 90]]),
      held: ["TSLA"],
      notified: new Set(["seeded"]),
      alerts: [],
    };
    expect(await runScanChangeCheck({ DB: fakeDb(state) })).toEqual({ fired: 1, sent: 0 });
    expect(state.alerts).toHaveLength(1);
  });
});

describe("pushRuleAlerts", () => {
  it("sends nothing without a subscribed device", async () => {
    const state: FakeState = { subs: [], candle: null, held: [], notified: new Set(), alerts: [] };
    expect(await pushRuleAlerts({ DB: fakeDb(state) }, [{ symbol: "TSLA", message: "m" }])).toEqual({ sent: 0 });
  });
});

describe("runScanWatchdog", () => {
  const thursday = new Date("2026-11-26T07:00:00Z");

  it("warns once when the scan missed two weeknights", async () => {
    const state: FakeState = {
      subs: [],
      candle: null,
      held: [],
      notified: new Set(),
      alerts: [],
      publishedAt: "2026-11-24T08:21:29Z",
    };
    const env = { DB: fakeDb(state) };
    expect(await runScanWatchdog(env, thursday)).toEqual({ fired: true, sent: 0 });
    expect(state.alerts[0]?.kind).toBe("scan-stale");
    expect(await runScanWatchdog(env, new Date("2026-11-26T08:00:00Z"))).toEqual({
      fired: false,
      sent: 0,
    });
    expect(state.alerts).toHaveLength(1);
  });

  it("stays quiet while the scan is current", async () => {
    const state: FakeState = {
      subs: [],
      candle: null,
      held: [],
      notified: new Set(),
      alerts: [],
      publishedAt: "2026-11-25T22:35:00Z",
    };
    expect(await runScanWatchdog({ DB: fakeDb(state) }, thursday)).toEqual({ fired: false, sent: 0 });
  });
});
