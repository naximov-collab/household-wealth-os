import { describe, expect, it } from "vitest";
import {
  mergeTransactionHistories,
  transactionFingerprint,
  type RawTransaction,
} from "../src/index.js";

function row(
  partial: Partial<RawTransaction> & Pick<RawTransaction, "account" | "description">,
): RawTransaction {
  return {
    tradeDate: "2026-01-01",
    settleDate: "2026-01-03",
    reference: "B1",
    unitCostP: 100,
    quantity: 10,
    valueGbp: -10,
    ...partial,
  };
}

describe("incremental history merge", () => {
  it("adds only new fingerprints", () => {
    const existing = [
      row({ reference: "B1", description: "Tesla buy" }),
      row({ reference: "B2", description: "Apple buy", tradeDate: "2026-02-01" }),
    ];
    const incoming = [
      row({ reference: "B1", description: "Tesla buy" }), // dupe
      row({ reference: "B3", description: "ASML buy", tradeDate: "2026-03-01" }),
    ];
    const m = mergeTransactionHistories(existing, incoming);
    expect(m.previousCount).toBe(2);
    expect(m.added).toHaveLength(1);
    expect(m.skippedDuplicates).toBe(1);
    expect(m.newCount).toBe(3);
    expect(m.merged.map((t) => t.reference).sort()).toEqual(["B1", "B2", "B3"]);
  });

  it("same fingerprint regardless of object identity", () => {
    const a = row({ reference: "S9", description: "Sell X", quantity: 2, valueGbp: 50 });
    const b = row({ reference: "S9", description: "Sell X", quantity: 2, valueGbp: 50 });
    expect(transactionFingerprint(a)).toBe(transactionFingerprint(b));
  });

  it("sorts merged history by trade date", () => {
    const m = mergeTransactionHistories(
      [row({ tradeDate: "2026-06-01", reference: "B2", description: "late" })],
      [row({ tradeDate: "2026-01-01", reference: "B1", description: "early" })],
    );
    expect(m.merged[0].tradeDate).toBe("2026-01-01");
    expect(m.merged[1].tradeDate).toBe("2026-06-01");
  });
});
