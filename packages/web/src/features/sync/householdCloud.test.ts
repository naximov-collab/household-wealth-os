import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  putCloudStore,
  resetCloudCacheForTests,
  warmCloudStore,
} from "./householdCloud";
import { decryptHousehold, encryptHousehold, importHouseholdDek } from "./householdCrypto";
import type { DiskStoreFile } from "./syncKeys";

const DEK = "11".repeat(32);
const SOLAR = "wealth-os-solar-roi-v1";
const SANKEY = "wealth-os-sankey-v1";

/** In-memory household store with the Worker's If-Match rule. */
function fakeServer() {
  const state = { payload: null as string | null, updatedAt: "", calls: [] as string[] };
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    state.calls.push(`${method} ${url}`);
    if (url.endsWith("/key")) return Response.json({ dek: DEK });
    if (url.endsWith("/meta")) {
      return Response.json(state.payload ? { empty: false, updatedAt: state.updatedAt } : { empty: true });
    }
    if (method === "GET") {
      return state.payload ? new Response(state.payload) : Response.json({ empty: true });
    }
    const ifMatch = new Headers(init?.headers).get("If-Match");
    if (state.payload && ifMatch !== state.updatedAt) return Response.json({ error: "Conflict" }, { status: 409 });
    state.payload = String(init?.body);
    state.updatedAt = (JSON.parse(state.payload) as { updatedAt: string }).updatedAt;
    return Response.json({ ok: true });
  });
  return { state, fetchFn };
}

let clock = 0;
function file(bags: Record<string, string>, client = "phone"): DiskStoreFile {
  clock += 1;
  return {
    version: 1,
    updatedAt: new Date(Date.UTC(2026, 10, 19, 12, 0, clock)).toISOString(),
    bags,
    lastClientId: client,
  };
}

describe("putCloudStore", () => {
  let server: ReturnType<typeof fakeServer>;
  beforeEach(() => {
    resetCloudCacheForTests();
    server = fakeServer();
    vi.stubGlobal("fetch", server.fetchFn);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uploads once per save after the first, with no check or download first", async () => {
    await putCloudStore(file({ [SOLAR]: '{"a":1}' }));
    server.state.calls.length = 0;
    await putCloudStore(file({ [SOLAR]: '{"a":2}' }));
    expect(server.state.calls).toEqual(["PUT /api/household"]);
  });

  it("after a background warm-up, the first save is a single upload", async () => {
    await putCloudStore(file({ [SOLAR]: '{"a":1}' }, "pc"));
    resetCloudCacheForTests(); // a phone opening the app later
    await warmCloudStore();
    server.state.calls.length = 0;
    await putCloudStore(file({ [SOLAR]: '{"a":1}', [SANKEY]: '{"b":1}' }));
    expect(server.state.calls).toEqual(["PUT /api/household"]);
  });

  it("when another device saved in between, downloads, merges and keeps both", async () => {
    await putCloudStore(file({ [SOLAR]: '{"a":1}' }));
    // The PC saves a new section; this phone still holds the older copy.
    const key = await importHouseholdDek(DEK);
    const pc = await encryptHousehold(key, file({ [SOLAR]: '{"a":1}', [SANKEY]: '{"pc":1}' }, "pc"));
    server.state.payload = JSON.stringify(pc);
    server.state.updatedAt = pc.updatedAt;
    server.state.calls.length = 0;

    await putCloudStore(file({ [SOLAR]: '{"a":2}' }));
    expect(server.state.calls).toEqual(["PUT /api/household", "GET /api/household", "PUT /api/household"]);
    const stored = await decryptHousehold(key, JSON.parse(server.state.payload!));
    expect(stored.bags[SANKEY]).toBe('{"pc":1}');
    expect(stored.bags[SOLAR]).toBeDefined();
  });
});
