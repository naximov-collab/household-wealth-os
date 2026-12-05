/**
 * Local usage log — pages, dwell time, and UI interactions.
 * Stays off the household backup / shared Live bags.
 * Amounts, search text, and account names are stripped.
 */

const ACTIVITY_KEY = "wealth-os-activity-v1";
const ACTIVITY_MAX = 4_000;

export type ActivityType =
  | "page"
  | "leave"
  | "click"
  | "change"
  | "search"
  | "scrub"
  | "hide"
  | "show"
  | "idle"
  | "resume";

export type ActivityEvent = {
  id: string;
  t: number;
  type: ActivityType;
  path: string;
  ms?: number;
  name?: string;
  kind?: string;
  href?: string;
  demo?: boolean;
  vp?: "phone" | "tablet" | "desktop";
};

export type ActivityStore = {
  version: 1;
  enabled: boolean;
  updatedAt: string;
  events: ActivityEvent[];
};

type ActivitySummary = {
  eventCount: number;
  since: number;
  pageTime: Array<{ path: string; label: string; ms: number; visits: number }>;
  clicks: Array<{ name: string; n: number }>;
  searches: number;
  scrubs: number;
};

const PATH_LABELS: Record<string, string> = {
  "/": "Today",
  "/markets": "Markets",
  "/portfolio": "Portfolio",
  "/tools": "More tools",
  "/markets/labs": "Labs",
  "/capture": "Capture",
  "/transactions": "Transactions",
  "/performance": "Performance",
  "/risk": "Risk",
  "/equity": "Employer ShareSave",
  "/private": "Private Holdings",
  "/crypto": "Crypto",
  "/property": "Property",
  "/home-energy": "Home energy",
  "/debts": "Debts",
  "/accounts": "Bank accounts",
  "/cashflow": "Calendar",
  "/cashflow/history": "Categories",
  "/cashflow/forecast": "Plan",
  "/tax": "Tax",
  "/plan/purchase": "Big purchase",
  "/plan/stress": "Stress",
  "/plan/retirement": "Retirement",
  "/coach": "Coach",
  "/settings": "Settings",
  "/settings/categories": "Manage categories",
  "/settings/activity": "Activity",
  "/settings/policy": "Investment policy",
  "/guide": "Household guide",
  "/whats-new": "What's new",
  "/markets/scout": "Ideas",
  "/markets/review": "Watchlist",
  "/markets/journal": "Decisions",
};

type Listener = (store: ActivityStore) => void;

let cache: ActivityStore | null = null;
let seq = 0;
const listeners = new Set<Listener>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let diskTimer: ReturnType<typeof setTimeout> | null = null;

export function pathLabel(path: string): string {
  const bare = path.split("?")[0] || "/";
  return PATH_LABELS[bare] ?? bare;
}

export function viewportBucket(w = window.innerWidth): ActivityEvent["vp"] {
  if (w < 640) return "phone";
  if (w < 1024) return "tablet";
  return "desktop";
}

function redactLabel(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  s = s.replace(/£[\d,]+(?:\.\d+)?/g, "£…");
  s = s.replace(/(?<![A-Za-z])\d[\d,]{2,}(?:\.\d+)?/g, "…");
  if (s.length > 56) s = `${s.slice(0, 55).trimEnd()}…`;
  return s;
}

function emptyStore(): ActivityStore {
  return {
    version: 1,
    enabled: true,
    updatedAt: new Date().toISOString(),
    events: [],
  };
}

function readStore(): ActivityStore {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    if (!raw) {
      cache = emptyStore();
      return cache;
    }
    const p = JSON.parse(raw) as Partial<ActivityStore>;
    cache = {
      version: 1,
      enabled: p.enabled !== false,
      updatedAt: p.updatedAt ?? new Date().toISOString(),
      events: Array.isArray(p.events) ? p.events : [],
    };
    return cache;
  } catch {
    cache = emptyStore();
    return cache;
  }
}

function emit() {
  if (!cache) return;
  for (const l of listeners) l(cache);
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushActivityNow();
  }, 1_600);
}

function scheduleDisk() {
  if (diskTimer) return;
  diskTimer = setTimeout(() => {
    diskTimer = null;
    void pushActivityToDisk();
  }, 8_000);
}

export function flushActivityNow() {
  if (!cache) return;
  try {
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(cache));
  } catch {
    /* quota */
  }
}

export function subscribeActivity(fn: Listener): () => void {
  listeners.add(fn);
  fn(readStore());
  return () => listeners.delete(fn);
}

export function getActivityStore(): ActivityStore {
  return readStore();
}

export function setActivityEnabled(enabled: boolean) {
  const s = readStore();
  s.enabled = enabled;
  s.updatedAt = new Date().toISOString();
  cache = s;
  flushActivityNow();
  emit();
}

export function clearActivity() {
  cache = { ...emptyStore(), enabled: readStore().enabled };
  flushActivityNow();
  emit();
  void pushActivityToDisk(true);
}

export function recordActivity(
  partial: Omit<ActivityEvent, "id" | "t"> & { t?: number },
) {
  const s = readStore();
  if (!s.enabled) return;
  seq += 1;
  const ev: ActivityEvent = {
    id: `${partial.t ?? Date.now()}-${seq}`,
    t: partial.t ?? Date.now(),
    type: partial.type,
    path: partial.path || "/",
    ms: partial.ms,
    name: partial.name ? redactLabel(partial.name) : undefined,
    kind: partial.kind,
    href: partial.href,
    demo: partial.demo,
    vp: partial.vp,
  };
  s.events.push(ev);
  if (s.events.length > ACTIVITY_MAX) {
    s.events.splice(0, s.events.length - ACTIVITY_MAX);
  }
  s.updatedAt = new Date().toISOString();
  cache = s;
  schedulePersist();
  scheduleDisk();
  emit();
}

export function summariseActivity(
  events: ActivityEvent[],
  since = Date.now() - 7 * 24 * 60 * 60 * 1000,
): ActivitySummary {
  const slice = events.filter((e) => e.t >= since);
  const time = new Map<string, { ms: number; visits: number }>();
  const clicks = new Map<string, number>();
  let searches = 0;
  let scrubs = 0;

  for (const e of slice) {
    if (e.type === "page") {
      const cur = time.get(e.path) ?? { ms: 0, visits: 0 };
      cur.visits += 1;
      time.set(e.path, cur);
    } else if (e.type === "leave" && e.ms && e.ms > 0) {
      const cur = time.get(e.path) ?? { ms: 0, visits: 0 };
      cur.ms += e.ms;
      time.set(e.path, cur);
    } else if (e.type === "click" || e.type === "change") {
      const key = e.name || e.kind || "control";
      clicks.set(key, (clicks.get(key) ?? 0) + 1);
    } else if (e.type === "search") {
      searches += 1;
    } else if (e.type === "scrub") {
      scrubs += 1;
    }
  }

  const pageTime = [...time.entries()]
    .map(([path, v]) => ({
      path,
      label: pathLabel(path),
      ms: v.ms,
      visits: v.visits,
    }))
    .sort((a, b) => b.ms - a.ms || b.visits - a.visits);

  const clickRows = [...clicks.entries()]
    .map(([name, n]) => ({ name, n }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 20);

  return {
    eventCount: slice.length,
    since,
    pageTime,
    clicks: clickRows,
    searches,
    scrubs,
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return "<1s";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const mins = m % 60;
  return mins ? `${h}h ${mins}m` : `${h}h`;
}

export function downloadActivityJson(store: ActivityStore) {
  const blob = new Blob([JSON.stringify(store, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `wealth-os-activity-${store.updatedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function pushActivityToDisk(replace = false) {
  if (import.meta.env.PROD) return;
  const s = readStore();
  try {
    await fetch("/api/activity-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        events: replace ? [] : s.events.slice(-800),
        enabled: s.enabled,
        replace,
        updatedAt: s.updatedAt,
      }),
    });
  } catch {
    /* preview / Pages has no disk API */
  }
}

export async function pullActivityFromDisk(): Promise<number> {
  if (import.meta.env.PROD) return 0;
  try {
    const res = await fetch("/api/activity-log", {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { events?: ActivityEvent[] };
    const incoming = Array.isArray(data.events) ? data.events : [];
    if (incoming.length === 0) return 0;
    const s = readStore();
    const seen = new Set(s.events.map((e) => e.id));
    let added = 0;
    for (const ev of incoming) {
      if (!ev?.id || seen.has(ev.id)) continue;
      s.events.push(ev);
      seen.add(ev.id);
      added++;
    }
    if (added) {
      s.events.sort((a, b) => a.t - b.t);
      if (s.events.length > ACTIVITY_MAX) {
        s.events.splice(0, s.events.length - ACTIVITY_MAX);
      }
      s.updatedAt = new Date().toISOString();
      cache = s;
      flushActivityNow();
      emit();
    }
    return added;
  } catch {
    return 0;
  }
}
