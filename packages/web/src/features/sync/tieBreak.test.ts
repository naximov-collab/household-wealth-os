import { describe, expect, it } from "vitest";
import { mergeBagValue } from "./syncKeys";
import { localHasUnsyncedExtras } from "./syncReconcile";

const SNAP = "hl-portfolio-snapshot-v2";
const CRYPTO = "wealth-os-crypto-v1";
const T = "2026-11-19T10:00:00.000Z";

/** One push from `device` then a pull on `other`: returns whether each still thinks it has unsent changes. */
function exchange(key: string, phone: string, pc: string) {
  // The phone uploads first: the server holds what the merge gives.
  const server1 = mergeBagValue(key, pc, phone);
  // The PC pulls: does it think it has something the server lacks?
  const pcExtras = localHasUnsyncedExtras({ [key]: server1 }, { [key]: pc });
  const server2 = pcExtras ? mergeBagValue(key, server1, pc) : server1;
  const pcLocal = mergeBagValue(key, server2, pc);
  const phoneLocal = mergeBagValue(key, server2, phone);
  return {
    pcExtras,
    phoneExtrasAfter: localHasUnsyncedExtras({ [key]: server2 }, { [key]: phoneLocal }),
    pcExtrasAfter: localHasUnsyncedExtras({ [key]: server2 }, { [key]: pcLocal }),
    agree: pcLocal === phoneLocal && pcLocal === server2,
  };
}

describe("equal clocks, different contents (each device refreshed prices)", () => {
  const phone = JSON.stringify({ version: 2, updatedAt: T, pricesAsOf: "2026-11-19T18:50:00Z", marketValues: { a: 101 } });
  const pc = JSON.stringify({ version: 2, updatedAt: T, pricesAsOf: "2026-11-19T18:51:00Z", marketValues: { a: 102 } });

  it("both devices pick the same portfolio, whichever side merges", () => {
    expect(mergeBagValue(SNAP, pc, phone)).toBe(mergeBagValue(SNAP, phone, pc));
  });

  it("settles after at most one extra upload instead of ping-ponging", () => {
    for (const [a, b] of [
      [phone, pc],
      [pc, phone],
    ]) {
      const r = exchange(SNAP, a, b);
      expect(r.phoneExtrasAfter).toBe(false);
      expect(r.pcExtrasAfter).toBe(false);
      expect(r.agree).toBe(true);
    }
  });

  it("does the same for list rows without their own clock (coin prices)", () => {
    const bag = (price: number) =>
      JSON.stringify({ version: 1, updatedAt: T, positions: [{ id: "btc", asset: "BTC", quantity: 0.5, priceGbp: price }] });
    expect(mergeBagValue(CRYPTO, bag(60000), bag(61000))).toBe(mergeBagValue(CRYPTO, bag(61000), bag(60000)));
    const r = exchange(CRYPTO, bag(60000), bag(61000));
    expect([r.phoneExtrasAfter, r.pcExtrasAfter, r.agree]).toEqual([false, false, true]);
  });
});

describe("a price refresh is never undone by an older copy", () => {
  it("on a clock tie, the later price time wins even when the older copy sorts higher", () => {
    const book = (pricesAsOf: string, value: number) =>
      JSON.stringify({ version: 2, importedAt: T, updatedAt: T, holdings: [], marketValues: { a: value }, pricesAsOf });
    const fresh = book("2026-11-19T18:55:00.000Z", 100);
    const stale = book("2026-11-19T18:40:00.000Z", 999); // "999" > "100" in text order
    expect(stale > fresh).toBe(true); // text order alone would pick the stale prices
    expect(mergeBagValue(SNAP, stale, fresh)).toBe(fresh);
    expect(mergeBagValue(SNAP, fresh, stale)).toBe(fresh);
    expect(localHasUnsyncedExtras({ [SNAP]: stale }, { [SNAP]: fresh })).toBe(true);
    expect(localHasUnsyncedExtras({ [SNAP]: fresh }, { [SNAP]: stale })).toBe(false);
  });
});

describe("real edits still win", () => {
  it("a newer bag's rows beat an older bag's, even when rows have no clock", () => {
    const older = JSON.stringify({ version: 1, updatedAt: T, positions: [{ id: "btc", asset: "BTC", quantity: 0.5 }] });
    const edited = JSON.stringify({
      version: 1,
      updatedAt: "2026-11-19T10:05:00.000Z",
      positions: [{ id: "btc", asset: "BTC", quantity: 0.6 }],
    });
    const merged = JSON.parse(mergeBagValue(CRYPTO, older, edited)) as { positions: Array<{ quantity: number }> };
    expect(merged.positions[0].quantity).toBe(0.6);
    expect(localHasUnsyncedExtras({ [CRYPTO]: older }, { [CRYPTO]: edited })).toBe(true);
  });

  it("an unstamped bag still keeps this device's edit", () => {
    expect(mergeBagValue("wealth-os-tax-v1", '{"rate":20}', '{"rate":40}')).toBe('{"rate":40}');
  });
});
