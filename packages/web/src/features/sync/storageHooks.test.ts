import { describe, expect, it } from "vitest";
import { hookStorageWrites } from "./storageHooks";

/**
 * Stand-in for the browser's Storage: methods live on the prototype, like the
 * real one, so only a prototype hook can see calls made as storage.setItem().
 */
function makeStorageClass() {
  class FakeStorage {
    data = new Map<string, string>();
    getItem(k: string) {
      return this.data.get(k) ?? null;
    }
    setItem(k: string, v: string) {
      this.data.set(k, String(v));
    }
    removeItem(k: string) {
      this.data.delete(k);
    }
  }
  return FakeStorage;
}

describe("hookStorageWrites", () => {
  it("reports writes made through the normal method call", () => {
    const Cls = makeStorageClass();
    const store = new Cls() as unknown as Storage;
    const sets: string[] = [];
    const removes: string[] = [];
    hookStorageWrites(store, (k) => sets.push(k), (k) => removes.push(k));
    store.setItem("hl-portfolio-snapshot-v2", "{}");
    store.removeItem("hl-portfolio-snapshot-v2");
    expect(sets).toEqual(["hl-portfolio-snapshot-v2"]);
    expect(removes).toEqual(["hl-portfolio-snapshot-v2"]);
    expect(store.getItem("hl-portfolio-snapshot-v2")).toBeNull();
  });

  it("ignores other storage objects of the same kind (sessionStorage)", () => {
    const Cls = makeStorageClass();
    const local = new Cls() as unknown as Storage;
    const session = new Cls() as unknown as Storage;
    const sets: string[] = [];
    hookStorageWrites(local, (k) => sets.push(k), () => {});
    session.setItem("x", "1");
    expect(sets).toEqual([]);
    expect(session.getItem("x")).toBe("1");
  });

  it("writes through the native methods without reporting", () => {
    const Cls = makeStorageClass();
    const store = new Cls() as unknown as Storage;
    const sets: string[] = [];
    const native = hookStorageWrites(store, (k) => sets.push(k), () => {});
    native.setItem("a", "1");
    expect(store.getItem("a")).toBe("1");
    expect(sets).toEqual([]);
  });

  it("removes the items Firefox stored from the old assignment hook", () => {
    const Cls = makeStorageClass();
    const store = new Cls() as unknown as Storage;
    store.setItem("setItem", "(key, value) => { … }");
    store.setItem("removeItem", "(key) => { … }");
    hookStorageWrites(store, () => {}, () => {});
    expect(store.getItem("setItem")).toBeNull();
    expect(store.getItem("removeItem")).toBeNull();
  });
});
