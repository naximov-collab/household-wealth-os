import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { householdViewsStore } from "@/features/sankey/lib/sankeySeed";
import { SANKEY_KEY } from "@/features/sankey/lib/sankeyModel";
import {
  loadSankeyViewsStore,
  saveSankeyViewsStore,
} from "@/features/sankey/lib/sankeyStore";

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("sankey Live bag", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a saved view after reload", () => {
    const store = householdViewsStore();
    const view = store.views[0];
    expect(view).toBeTruthy();
    const next = {
      ...store,
      views: store.views.map((v) =>
        v.id === view!.id
          ? {
              ...v,
              lines: v.lines.map((line, i) =>
                i === 0 ? { ...line, amount: 99 } : line,
              ),
            }
          : v,
      ),
    };
    saveSankeyViewsStore(next);
    const raw = localStorage.getItem(SANKEY_KEY);
    expect(raw).toBeTruthy();
    const reloaded = loadSankeyViewsStore();
    const first = reloaded.views[0]?.lines[0];
    expect(first?.amount).toBe(99);
  });
});
