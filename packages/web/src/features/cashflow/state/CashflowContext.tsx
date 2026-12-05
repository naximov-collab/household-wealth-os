import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  buildDemoCashflowBook,
  cashToNetWorthLine,
  currentDate,
  deletePlannedItemFromMonth,
  editPlannedItemFromMonth,
  emptyCashflowBook,
  historicMonthlyCashflow,
  historicStatementMonths,
  retirePlannedAgainstHistoric,
  statementCoverageCut,
  syncRecurringCashflowFromBank,
  type BankTransaction,
  type CashflowBook,
  type CashflowItem,
  type NetWorthLine,
} from "@investment-tracker/core";
import {
  clearCashflowBook,
  loadCashflowBook,
  saveCashflowBook,
} from "@/features/cashflow/lib/cashflowStore";
import { useBagReload } from "@/features/sync/useBagReload";
import { useAppMode } from "@/features/settings/state/AppModeContext";

type CashflowContextValue = {
  book: CashflowBook;
  cashLine: NetWorthLine | null;
  isReadOnly: boolean;
  setCashBalance: (n: number, asOf?: string | null) => void;
  setEmergencyMonths: (n: number) => void;
  upsertItem: (item: CashflowItem) => void;
  removeItem: (id: string) => void;
  /** Edit forecast plan from YYYY-MM onward (splits recurring series). */
  editPlannedFromMonth: (
    id: string,
    fromMonth: string,
    item: CashflowItem,
  ) => void;
  /** Delete forecast plan; recurring truncates from YYYY-MM onward. */
  deletePlannedFromMonth: (id: string, fromMonth: string) => void;
  replaceBook: (book: CashflowBook) => void;
  /** Stamp planned items covered by historic statement months. Demo no-op. */
  retireCoveredPlans: (txns: BankTransaction[]) => void;
  /** Recompute high-confidence recurring series from bank history. Demo no-op. */
  syncRecurringFromBank: (txns: BankTransaction[]) => void;
  clearLiveCashflow: () => void;
};

const CashflowContext = createContext<CashflowContextValue | null>(null);

export function CashflowProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const [liveBook, setLiveBook] = useState<CashflowBook>(() =>
    loadCashflowBook(),
  );
  /** Mutators must not close over a stale book (banking retire vs Add plan). */
  const liveBookRef = useRef(liveBook);
  liveBookRef.current = liveBook;

  useBagReload(["wealth-os-cashflow-v1"], loadCashflowBook, liveBookRef, setLiveBook);

  const demo = useMemo(() => (isDemo ? buildDemoCashflowBook() : null), [isDemo]);
  const book = demo ?? liveBook;
  const isReadOnly = isDemo;
  const asOf = currentDate();
  const cashLine = useMemo(
    () => cashToNetWorthLine(book.cashBalance, asOf),
    [book.cashBalance, asOf],
  );

  const persist = useCallback(
    (
      next: CashflowBook,
      edit?: { removedIds?: string[]; restoredIds?: string[] },
    ) => {
      liveBookRef.current = next;
      saveCashflowBook(next, edit);
      setLiveBook(next);
    },
    [],
  );

  const setCashBalance = useCallback(
    (n: number, asOf?: string | null) => {
      if (isDemo) return;
      const amount = Math.max(0, n);
      const day =
        typeof asOf === "string" && /^\d{4}-\d{2}-\d{2}/.test(asOf)
          ? asOf.slice(0, 10)
          : currentDate();
      persist({
        ...liveBookRef.current,
        cashBalance: amount,
        cashBalanceAsOf: amount > 0 ? day : undefined,
      });
    },
    [isDemo, persist],
  );

  const setEmergencyMonths = useCallback(
    (n: number) => {
      if (isDemo) return;
      persist({
        ...liveBookRef.current,
        emergencyMonthsTarget: Math.max(0, Math.min(24, n)),
      });
    },
    [isDemo, persist],
  );

  const upsertItem = useCallback(
    (item: CashflowItem) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      const prev = current.items.find((x) => x.id === item.id);
      const merged: CashflowItem =
        prev?.supersededMonths?.length && !item.supersededMonths
          ? { ...item, supersededMonths: prev.supersededMonths }
          : item;
      const items = current.items.some((x) => x.id === merged.id)
        ? current.items.map((x) => (x.id === merged.id ? merged : x))
        : [...current.items, merged];
      persist({ ...current, items }, { restoredIds: [merged.id] });
    },
    [isDemo, persist],
  );

  const removeItem = useCallback(
    (id: string) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      persist(
        {
          ...current,
          items: current.items.filter((x) => x.id !== id),
        },
        { removedIds: [id] },
      );
    },
    [isDemo, persist],
  );

  const editPlannedFromMonth = useCallback(
    (id: string, fromMonth: string, item: CashflowItem) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      const result = editPlannedItemFromMonth(
        current.items,
        id,
        fromMonth,
        item,
      );
      if (!result.changed) return;
      persist(
        { ...current, items: result.items },
        {
          removedIds: result.removedIds,
          restoredIds: result.addedIds.length ? result.addedIds : [id],
        },
      );
    },
    [isDemo, persist],
  );

  const deletePlannedFromMonth = useCallback(
    (id: string, fromMonth: string) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      const result = deletePlannedItemFromMonth(
        current.items,
        id,
        fromMonth,
      );
      if (!result.changed) return;
      persist(
        { ...current, items: result.items },
        { removedIds: result.removedIds },
      );
    },
    [isDemo, persist],
  );

  const replaceBook = useCallback(
    (b: CashflowBook) => {
      if (isDemo) return;
      persist(b);
    },
    [isDemo, persist],
  );

  const retireCoveredPlans = useCallback(
    (txns: BankTransaction[]) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      const { months } = historicMonthlyCashflow(txns);
      const covered = historicStatementMonths(months);
      // The newest statement month is only covered up to its last row; plans
      // due later in that month stay live until a later upload reaches them.
      const cut = statementCoverageCut(months);
      const { items, changed } = retirePlannedAgainstHistoric(
        current.items,
        covered,
        cut && cut > currentDate() ? currentDate() : cut,
      );
      if (changed) persist({ ...current, items });
    },
    [isDemo, persist],
  );

  const syncRecurringFromBank = useCallback(
    (txns: BankTransaction[]) => {
      if (isDemo) return;
      const current = liveBookRef.current;
      const { items, changed } = syncRecurringCashflowFromBank(
        txns,
        current.items,
      );
      if (changed) persist({ ...current, items });
    },
    [isDemo, persist],
  );

  const clearLiveCashflow = useCallback(() => {
    if (isDemo) return;
    clearCashflowBook();
    const empty = emptyCashflowBook();
    liveBookRef.current = empty;
    setLiveBook(empty);
  }, [isDemo]);

  const value = useMemo(
    () => ({
      book,
      cashLine,
      isReadOnly,
      setCashBalance,
      setEmergencyMonths,
      upsertItem,
      removeItem,
      editPlannedFromMonth,
      deletePlannedFromMonth,
      replaceBook,
      retireCoveredPlans,
      syncRecurringFromBank,
      clearLiveCashflow,
    }),
    [
      book,
      cashLine,
      isReadOnly,
      setCashBalance,
      setEmergencyMonths,
      upsertItem,
      removeItem,
      editPlannedFromMonth,
      deletePlannedFromMonth,
      replaceBook,
      retireCoveredPlans,
      syncRecurringFromBank,
      clearLiveCashflow,
    ],
  );

  return (
    <CashflowContext.Provider value={value}>{children}</CashflowContext.Provider>
  );
}

export function useCashflow(): CashflowContextValue {
  const ctx = useContext(CashflowContext);
  if (!ctx) throw new Error("useCashflow must be used within CashflowProvider");
  return ctx;
}
