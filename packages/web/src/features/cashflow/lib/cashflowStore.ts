import { emptyCashflowBook, type CashflowBook } from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

const cashflowBag = defineBag<CashflowBook>({
  key: "wealth-os-cashflow-v1",
  empty: emptyCashflowBook,
  read: (p) => {
    const asOf =
      typeof p.cashBalanceAsOf === "string" &&
      /^\d{4}-\d{2}-\d{2}/.test(p.cashBalanceAsOf)
        ? p.cashBalanceAsOf.slice(0, 10)
        : undefined;
    return {
      cashBalance: Number(p.cashBalance) || 0,
      cashBalanceAsOf: asOf,
      emergencyMonthsTarget: Number(p.emergencyMonthsTarget) || 3,
      items: Array.isArray(p.items) ? (p.items as CashflowBook["items"]) : [],
    };
  },
  tombstones: true,
});

export const loadCashflowBook = cashflowBag.load;
export const saveCashflowBook = cashflowBag.save;
export const clearCashflowBook = cashflowBag.clear;
