import { describe, expect, it } from "vitest";
import { mergeSharedBags } from "./syncKeys";

const cashKey = "wealth-os-cashflow-v1";
const taxKey = "wealth-os-tax-v1";

function bag(updatedAt: string, extra = {}) {
  return JSON.stringify({ updatedAt, ...extra });
}

describe("mergeSharedBags", () => {
  it("keeps the newer bag per key", () => {
    const remote = {
      [cashKey]: bag("2026-08-14T10:00:00.000Z", { n: "remote" }),
      [taxKey]: bag("2026-08-14T12:00:00.000Z", { n: "remote-tax" }),
    };
    const local = {
      [cashKey]: bag("2026-08-14T11:00:00.000Z", { n: "local" }),
      [taxKey]: bag("2026-08-14T11:00:00.000Z", { n: "local-tax" }),
    };
    const merged = mergeSharedBags(remote, local);
    expect(JSON.parse(merged[cashKey]!).n).toBe("local");
    expect(JSON.parse(merged[taxKey]!).n).toBe("remote-tax");
  });

  it("uses importedAt when a snapshot has no updatedAt", () => {
    const snapKey = "hl-portfolio-snapshot-v2";
    const remote = {
      [snapKey]: JSON.stringify({
        importedAt: "2026-08-14T12:00:00.000Z",
        n: "remote",
      }),
    };
    const local = {
      [snapKey]: JSON.stringify({
        importedAt: "2026-08-14T10:00:00.000Z",
        n: "local",
      }),
    };
    const merged = mergeSharedBags(remote, local);
    expect(JSON.parse(merged[snapKey]!).n).toBe("remote");
  });

  it("drops non-shared keys", () => {
    const merged = mergeSharedBags(
      { "wealth-os-data-mode": bag("2026-08-14T12:00:00.000Z") },
      { [cashKey]: bag("2026-08-14T12:00:00.000Z", { n: "ok" }) },
    );
    expect(merged["wealth-os-data-mode"]).toBeUndefined();
    expect(JSON.parse(merged[cashKey]!).n).toBe("ok");
  });
});
