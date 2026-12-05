import {
  emptyBankingBook,
  migrateBankPaymentReferences,
  type BankingBook,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

const bankingBag = defineBag<BankingBook>({
  key: "wealth-os-banking-v1",
  empty: emptyBankingBook,
  read: (p) => ({
    accounts: Array.isArray(p.accounts) ? (p.accounts as BankingBook["accounts"]) : [],
    transactions: Array.isArray(p.transactions)
      ? (p.transactions as BankingBook["transactions"])
      : [],
  }),
  tombstones: true,
  quotaMessage:
    "This browser cannot store that statement (storage is full). Try a shorter date range, or clear unused Live bank data in Settings.",
});

/** Loads the book and persists any payment-reference clean-up it had to apply. */
export function loadBankingBook(): BankingBook {
  const book = bankingBag.load();
  const migrated = migrateBankPaymentReferences(book);
  if (migrated !== book) {
    try {
      bankingBag.save(migrated);
    } catch {
      /* keep cleaned names in memory even if persist fails */
    }
  }
  return migrated;
}

export const saveBankingBook = bankingBag.save;
export const clearBankingBook = bankingBag.clear;
