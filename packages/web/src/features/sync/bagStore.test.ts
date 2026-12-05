import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineBag, listBag, onBagsChange } from "./bagStore";
import { REMOTE_SYNC_EVENT } from "./syncEvents";

function fakeStorage(quotaOnSet = false) {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quotaOnSet) {
        throw new DOMException("full", "QuotaExceededError");
      }
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
    raw: (k: string) => map.get(k),
  };
}

type Row = { id: string; n: number };

describe("listBag", () => {
  let store: ReturnType<typeof fakeStorage>;
  beforeEach(() => {
    store = fakeStorage();
    vi.stubGlobal("localStorage", store);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("loads [] for a missing, corrupt or wrongly shaped bag", () => {
    const bag = listBag<Row>("k", "rows");
    expect(bag.load()).toEqual([]);
    store.setItem("k", "{not json");
    expect(bag.load()).toEqual([]);
    store.setItem("k", JSON.stringify({ rows: "nope" }));
    expect(bag.load()).toEqual([]);
    store.setItem("k", "null");
    expect(bag.load()).toEqual([]);
  });

  it("writes rows under the field with version, clock and tombstones", () => {
    const bag = listBag<Row>("k", "rows");
    bag.save([{ id: "a", n: 1 }]);
    const first = JSON.parse(store.raw("k")!);
    expect(first).toMatchObject({ version: 1, rows: [{ id: "a", n: 1 }], deletedIds: {} });
    expect(Date.parse(first.updatedAt)).toBeGreaterThan(0);

    bag.save([], { removedIds: ["a"] });
    const second = JSON.parse(store.raw("k")!);
    expect(Object.keys(second.deletedIds)).toEqual(["a"]);

    bag.save([{ id: "a", n: 2 }], { restoredIds: ["a"] });
    expect(JSON.parse(store.raw("k")!).deletedIds).toEqual({});
    expect(bag.load()).toEqual([{ id: "a", n: 2 }]);

    bag.clear();
    expect(store.raw("k")).toBeUndefined();
  });

  it("turns a storage-quota failure into a readable error", () => {
    vi.stubGlobal("localStorage", fakeStorage(true));
    const bag = defineBag<{ x: number }>({
      key: "k",
      empty: () => ({ x: 0 }),
      read: (p) => ({ x: Number(p.x) }),
      quotaMessage: "Too big for this browser.",
    });
    expect(() => bag.save({ x: 1 })).toThrow("Too big for this browser.");
  });
});

describe("defineBag", () => {
  beforeEach(() => vi.stubGlobal("localStorage", fakeStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it("spreads the value, stamps a fresh clock over a stale one and skips tombstones by default", () => {
    const bag = defineBag<{ version: 1; updatedAt: string; total: number }>({
      key: "k",
      empty: () => ({ version: 1, updatedAt: "", total: 0 }),
      read: (p) =>
        typeof p.total === "number"
          ? { version: 1, updatedAt: String(p.updatedAt), total: p.total }
          : null,
    });
    bag.save({ version: 1, updatedAt: "2000-01-01T00:00:00.000Z", total: 5 });
    const raw = JSON.parse(localStorage.getItem("k")!);
    expect(raw.total).toBe(5);
    expect(raw.updatedAt).not.toBe("2000-01-01T00:00:00.000Z");
    expect("deletedIds" in raw).toBe(false);
    expect(bag.load().total).toBe(5);

    localStorage.setItem("k", JSON.stringify({ total: "oops" }));
    expect(bag.load()).toEqual({ version: 1, updatedAt: "", total: 0 });
  });
});

describe("onBagsChange", () => {
  const win = new EventTarget();
  beforeEach(() => vi.stubGlobal("window", win));
  afterEach(() => vi.unstubAllGlobals());

  it("fires for this bag from another tab or a remote pull, with the keys that changed", () => {
    const seen: Array<string[] | null> = [];
    const off = onBagsChange(["a", "b"], (changed) => seen.push(changed));

    win.dispatchEvent(Object.assign(new Event("storage"), { key: "a" }));
    win.dispatchEvent(Object.assign(new Event("storage"), { key: "zzz" }));
    win.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    win.dispatchEvent(new CustomEvent(REMOTE_SYNC_EVENT, { detail: { keys: ["b", "c"] } }));
    win.dispatchEvent(new CustomEvent(REMOTE_SYNC_EVENT, { detail: { keys: ["c"] } }));
    win.dispatchEvent(new CustomEvent(REMOTE_SYNC_EVENT, { detail: {} }));
    expect(seen).toEqual([["a"], null, ["b", "c"], null]);

    off();
    win.dispatchEvent(Object.assign(new Event("storage"), { key: "a" }));
    expect(seen).toHaveLength(4);
  });
});
