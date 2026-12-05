import { describe, expect, it } from "vitest";
import {
  buildTxnSearchIndex,
  matchBankTransactionSearch,
  searchBankTransactions,
  searchTxnIndex,
} from "../src/txnSearch";
import type { BankTransaction } from "../src/banking";

const base: BankTransaction = {
  id: "1",
  accountId: "a",
  date: "2026-04-29",
  description: "Flex · Flex",
  amount: 3116.31,
  category: "Income other",
};

describe("matchBankTransactionSearch", () => {
  it("matches description", () => {
    expect(matchBankTransactionSearch(base, "flex")).toBe(true);
    expect(matchBankTransactionSearch(base, "tesco")).toBe(false);
  });

  it("matches amount free text", () => {
    expect(matchBankTransactionSearch(base, "3116.31")).toBe(true);
    expect(matchBankTransactionSearch(base, "£3,116.31")).toBe(true);
    expect(matchBankTransactionSearch(base, "3116")).toBe(true);
  });

  it("matches date forms", () => {
    expect(matchBankTransactionSearch(base, "2026-04-29")).toBe(true);
    expect(matchBankTransactionSearch(base, "2026-04")).toBe(true);
    expect(matchBankTransactionSearch(base, "29/04/2026")).toBe(true);
    expect(matchBankTransactionSearch(base, "april 2026")).toBe(true);
  });

  it("matches category and account label", () => {
    expect(matchBankTransactionSearch(base, "income")).toBe(true);
    expect(
      matchBankTransactionSearch(base, "monzo", {
        accountLabel: "Alex Monzo",
      }),
    ).toBe(true);
  });
});

describe("searchBankTransactions / index", () => {
  it("returns newest first", () => {
    const txns: BankTransaction[] = [
      { ...base, id: "old", date: "2026-01-01", description: "Waitrose" },
      { ...base, id: "new", date: "2026-05-01", description: "Waitrose" },
    ];
    const r = searchBankTransactions(txns, "waitrose");
    expect(r.map((t) => t.id)).toEqual(["new", "old"]);
  });

  it("reuses index without rebuilding", () => {
    const txns: BankTransaction[] = [
      { ...base, id: "1", description: "TESCO" },
      { ...base, id: "2", description: "WAITROSE" },
    ];
    const index = buildTxnSearchIndex(txns);
    expect(searchTxnIndex(index, "tesco").map((t) => t.id)).toEqual(["1"]);
    expect(searchTxnIndex(index, "wait").map((t) => t.id)).toEqual(["2"]);
  });
});
