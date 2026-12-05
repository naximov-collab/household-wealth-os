import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSnapshot, saveSnapshot } from "./portfolioStore";
import type { PortfolioSnapshot } from "./portfolioTypes";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => void m.set(k, v)),
    removeItem: vi.fn((k: string) => void m.delete(k)),
  };
}

const book = {
  version: 2,
  importedAt: "2026-11-19T10:00:00.000Z",
  updatedAt: "2026-11-19T10:00:00.000Z",
  transactionCount: 1,
  openCount: 1,
  summary: {},
  sources: [],
  holdings: [{ owner: "Alex", account: "ISA", stock: "Ocado Group plc", heldQty: 10, heldCost: 30 }],
} as unknown as PortfolioSnapshot;

describe("loadSnapshot", () => {
  let store: ReturnType<typeof memoryStorage>;
  beforeEach(() => {
    store = memoryStorage();
    vi.stubGlobal("localStorage", store);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does not re-save a book that is already stored in the current form", () => {
    saveSnapshot(book, { bumpClock: false });
    store.setItem.mockClear();
    expect(loadSnapshot()?.holdings).toHaveLength(1);
    expect(loadSnapshot()?.updatedAt).toBe("2026-11-19T10:00:00.000Z");
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it("upgrades an old-format book once, keeping its own clock", () => {
    store.setItem("hl-portfolio-snapshot-v1", JSON.stringify({ ...book, version: 1, sources: undefined }));
    store.setItem.mockClear();
    loadSnapshot();
    expect(store.setItem).toHaveBeenCalledTimes(1);
    expect(store.removeItem).toHaveBeenCalledWith("hl-portfolio-snapshot-v1");
    const saved = JSON.parse(store.getItem("hl-portfolio-snapshot-v2")!) as PortfolioSnapshot;
    expect(saved.updatedAt).toBe("2026-11-19T10:00:00.000Z");
    store.setItem.mockClear();
    loadSnapshot();
    expect(store.setItem).not.toHaveBeenCalled();
  });
});
