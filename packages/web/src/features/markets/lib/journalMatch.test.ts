import { describe, expect, it } from "vitest";
import type { ClearanceRecord, RawTransaction } from "@investment-tracker/engine";
import type { JournalEntry } from "@/features/markets/lib/journalStore";
import {
  applyJournalMatches,
  journalReviewDue,
  matchJournalToClearance,
  matchJournalToHl,
} from "./journalMatch";

function entry(
  partial: Partial<JournalEntry> & Pick<JournalEntry, "id" | "symbol" | "action">,
): JournalEntry {
  return {
    owner: "Alex",
    account: "ISA",
    sizeNote: "",
    thesis: "",
    invalidation: "",
    horizon: "",
    expectedOutcome: "",
    outcome: "pending",
    createdAt: "2026-08-01T12:00:00.000Z",
    updatedAt: "2026-08-01T12:00:00.000Z",
    ...partial,
  };
}

function clearance(
  partial: Partial<ClearanceRecord> & Pick<ClearanceRecord, "id" | "symbol" | "intent">,
): ClearanceRecord {
  return {
    stockName: partial.symbol,
    owner: "Alex",
    account: "ISA",
    state: "granted",
    requestedAt: "2026-08-01T09:00:00.000Z",
    grantedAt: "2026-08-01T09:30:00.000Z",
    validityHours: 48,
    updatedAt: "2026-08-01T09:30:00.000Z",
    ...partial,
  };
}

function txn(
  partial: Partial<RawTransaction> & Pick<RawTransaction, "reference" | "description">,
): RawTransaction {
  return {
    account: "ISA",
    tradeDate: "2026-08-02",
    settleDate: "2026-08-04",
    unitCostP: 25000,
    quantity: 10,
    valueGbp: 2_500,
    ...partial,
  };
}

describe("matchJournalToClearance", () => {
  it("links a pending swing-sell to a granted clearance", () => {
    const j = entry({ id: "j1", symbol: "TSLA", action: "swing-sell" });
    const c = clearance({ id: "c1", symbol: "TSLA", intent: "swing-sell" });
    expect(matchJournalToClearance(j, [c], new Set())?.id).toBe("c1");
  });

  it("skips hold entries", () => {
    const j = entry({ id: "j1", symbol: "TSLA", action: "hold" });
    const c = clearance({ id: "c1", symbol: "TSLA", intent: "sell" });
    expect(matchJournalToClearance(j, [c], new Set())).toBeNull();
  });
});

describe("matchJournalToHl", () => {
  it("matches a sell journal to a same-week HL sell", () => {
    const j = entry({ id: "j1", symbol: "TSLA", action: "sell" });
    const t = txn({
      reference: "S99",
      description: "Tesla Inc 10 @ 250",
      valueGbp: 2_500,
    });
    expect(matchJournalToHl(j, [t], new Set())?.reference).toBe("S99");
  });
});

describe("applyJournalMatches", () => {
  it("writes clearance id, HL ref, and marks the window traded", () => {
    const result = applyJournalMatches(
      [entry({ id: "j1", symbol: "TSLA", action: "sell" })],
      [clearance({ id: "c1", symbol: "TSLA", intent: "sell" })],
      [
        txn({
          reference: "S99",
          description: "Tesla Inc 10 @ 250",
          valueGbp: 2_500,
        }),
      ],
    );
    expect(result.entries[0]!.clearanceId).toBe("c1");
    expect(result.entries[0]!.hlReference).toBe("S99");
    expect(result.clearances[0]!.state).toBe("traded");
    expect(result.journalLinked).toBe(1);
    expect(result.hlLinked).toBe(1);
    expect(result.clearancesMarkedTraded).toBe(1);
  });
});

describe("journalReviewDue", () => {
  it("is due on or after the review date while pending", () => {
    const due = journalReviewDue(
      entry({
        id: "j1",
        symbol: "TSLA",
        action: "swing-sell",
        reviewOn: "2026-08-10",
      }),
      "2026-08-13",
    );
    expect(due?.daysOverdue).toBe(3);
    expect(
      journalReviewDue(
        entry({
          id: "j2",
          symbol: "TSLA",
          action: "swing-sell",
          reviewOn: "2026-08-20",
        }),
        "2026-08-13",
      ),
    ).toBeNull();
  });
});
