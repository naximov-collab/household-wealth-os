import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  bankAccountsToNetWorthLines,
  buildDemoBankingBook,
  categoriseAll,
  dedupeBankTransactionsForCashflow,
  emptyBankingBook,
  mergeBankTransactionsIncremental,
  type BankAccount,
  type BankTransaction,
  type BankingBook,
  type DedupeBankResult,
  type NetWorthLine,
  currentDate,
} from "@investment-tracker/core";
import {
  clearBankingBook,
  loadBankingBook,
  saveBankingBook,
} from "@/features/banking/lib/bankingStore";
import {
  idleBankCsvImportJob,
  runBankCsvImport,
  type BankCsvImportJob,
} from "@/features/banking/lib/runBankCsvImport";
import { useBagReload } from "@/features/sync/useBagReload";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useCategories } from "@/features/banking/state/CategoryContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";

type BankingContextValue = {
  book: BankingBook;
  bankLines: NetWorthLine[];
  /** Full-ledger Monzo card/Flex dedupe — lazy, shared by Accounts + Cashflow. */
  getCashflowDedupe: () => DedupeBankResult;
  csvImport: BankCsvImportJob;
  startCsvImport: (file: File, accountId: string) => void;
  dismissCsvImport: () => void;
  isReadOnly: boolean;
  upsertAccount: (a: BankAccount) => void;
  removeAccount: (id: string) => void;
  addTransactions: (
    txns: BankTransaction[],
  ) => { added: number; skippedDupes: number; updated: number } | void;
  updateTransaction: (t: BankTransaction) => void;
  /** Replace full transaction list (bulk category apply). */
  replaceTransactions: (txns: BankTransaction[]) => void;
  removeTransaction: (id: string) => void;
  recategoriseAllTransactions: (force?: boolean) => number;
  clearTransactions: (accountId?: string) => void;
  clearLiveBanking: () => void;
};

const BankingContext = createContext<BankingContextValue | null>(null);

export function BankingProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const { activeRules } = useCategories();
  const { retireCoveredPlans, syncRecurringFromBank } = useCashflow();
  const [live, setLive] = useState<BankingBook>(() => loadBankingBook());
  const [csvImport, setCsvImport] = useState<BankCsvImportJob>(idleBankCsvImportJob);
  const liveRef = useRef(live);
  liveRef.current = live;
  const rulesRef = useRef(activeRules);
  rulesRef.current = activeRules;
  const importGen = useRef(0);
  const persistRef = useRef<(next: BankingBook, edit?: { removedIds?: string[]; restoredIds?: string[] }) => void>(
    () => {},
  );

  useBagReload(["wealth-os-banking-v1"], loadBankingBook, liveRef, setLive);

  const demo = useMemo(() => (isDemo ? buildDemoBankingBook() : null), [isDemo]);
  const book = demo ?? live;
  const isReadOnly = isDemo;
  const asOf = currentDate();
  const bankLines = useMemo(
    () => bankAccountsToNetWorthLines(book.accounts, asOf),
    [book.accounts, asOf],
  );
  const dedupeCache = useRef<{
    txns: BankTransaction[];
    value: DedupeBankResult;
  } | null>(null);
  const getCashflowDedupe = useCallback(() => {
    const txns = isDemo
      ? buildDemoBankingBook().transactions
      : live.transactions;
    const hit = dedupeCache.current;
    if (hit && hit.txns === txns) return hit.value;
    const value = dedupeBankTransactionsForCashflow(txns);
    dedupeCache.current = { txns, value };
    return value;
  }, [isDemo, live.transactions]);

  const persist = useCallback(
    (
      next: BankingBook,
      edit?: { removedIds?: string[]; restoredIds?: string[] },
    ) => {
      if (isDemo) return;
      liveRef.current = next;
      saveBankingBook(next, edit);
      setLive(next);
    },
    [isDemo],
  );
  persistRef.current = persist;

  // Keep the cashflow plan in step with the ledger when it changes — an import,
  // an edit, or a pull from the other device. The mount run is skipped: the
  // session that last changed the ledger already did this work, and the
  // calendar re-runs it on the deduped set when opened, so a cold start does
  // not pay for a full historic rollup on every route.
  const ledgerMounted = useRef(false);
  useEffect(() => {
    if (isDemo) return;
    if (!ledgerMounted.current) {
      ledgerMounted.current = true;
      return;
    }
    retireCoveredPlans(live.transactions);
    syncRecurringFromBank(live.transactions);
  }, [isDemo, live.transactions, retireCoveredPlans, syncRecurringFromBank]);

  const upsertAccount = useCallback(
    (a: BankAccount) => {
      if (isDemo) return;
      const current = liveRef.current;
      const accounts = current.accounts.some((x) => x.id === a.id)
        ? current.accounts.map((x) => (x.id === a.id ? a : x))
        : [...current.accounts, a];
      persist({ ...current, accounts }, { restoredIds: [a.id] });
    },
    [isDemo, persist],
  );

  const removeAccount = useCallback(
    (id: string) => {
      if (isDemo) return;
      const current = liveRef.current;
      const droppedTxns = current.transactions
        .filter((t) => t.accountId === id)
        .map((t) => t.id);
      persist(
        {
          accounts: current.accounts.filter((a) => a.id !== id),
          transactions: current.transactions.filter((t) => t.accountId !== id),
        },
        { removedIds: [id, ...droppedTxns] },
      );
    },
    [isDemo, persist],
  );

  const dismissCsvImport = useCallback(() => {
    importGen.current += 1;
    setCsvImport(idleBankCsvImportJob());
  }, []);

  const startCsvImport = useCallback(
    (file: File, accountId: string) => {
      if (isDemo) {
        setCsvImport({
          ...idleBankCsvImportJob(),
          phase: "error",
          fileName: file.name,
          error: "Switch to Live to import CSVs.",
        });
        return;
      }
      const acc = liveRef.current.accounts.find((a) => a.id === accountId);
      if (!acc) {
        setCsvImport({
          ...idleBankCsvImportJob(),
          phase: "error",
          fileName: file.name,
          error: "Choose an account first.",
        });
        return;
      }
      const gen = ++importGen.current;
      setCsvImport({
        ...idleBankCsvImportJob(),
        phase: "reading",
        fileName: file.name,
        accountId,
        accountLabel: acc.label,
        targetPercent: 6,
      });
      void runBankCsvImport({
        file,
        accountId,
        accountLabel: acc.label,
        getLive: () => liveRef.current,
        persist: (book) => persistRef.current(book),
        rules: rulesRef.current,
        isCancelled: () => importGen.current !== gen,
        onProgress: (job) => {
          if (importGen.current === gen) setCsvImport(job);
        },
      });
    },
    [isDemo],
  );

  const addTransactions = useCallback(
    (txns: BankTransaction[]) => {
      if (isDemo || txns.length === 0) {
        return { added: 0, skippedDupes: 0, updated: 0 };
      }
      const current = liveRef.current;
      const merged = mergeBankTransactionsIncremental(
        current.transactions,
        txns,
        { maxRows: 12_000 },
      );
      const existingIds = new Set(current.transactions.map((t) => t.id));
      const categorised = merged.transactions.map((t) => {
        if (existingIds.has(t.id)) return t;
        return (
          categoriseAll([t], { force: false, rules: activeRules })[0] ?? t
        );
      });
      persist({
        ...current,
        transactions: categorised,
      });
      return {
        added: merged.added,
        skippedDupes: merged.skippedDupes,
        updated: merged.updated,
      };
    },
    [isDemo, persist, activeRules],
  );

  const updateTransaction = useCallback(
    (t: BankTransaction) => {
      if (isDemo) return;
      const current = liveRef.current;
      persist({
        ...current,
        transactions: current.transactions.map((x) => (x.id === t.id ? t : x)),
      });
    },
    [isDemo, persist],
  );

  const replaceTransactions = useCallback(
    (txns: BankTransaction[]) => {
      if (isDemo) return;
      persist({ ...liveRef.current, transactions: txns });
    },
    [isDemo, persist],
  );

  const removeTransaction = useCallback(
    (id: string) => {
      if (isDemo) return;
      const current = liveRef.current;
      persist(
        {
          ...current,
          transactions: current.transactions.filter((x) => x.id !== id),
        },
        { removedIds: [id] },
      );
    },
    [isDemo, persist],
  );

  const recategoriseAllTransactions = useCallback(
    (force = true) => {
      if (isDemo) return 0;
      const current = liveRef.current;
      const next = categoriseAll(current.transactions, {
        force,
        rules: activeRules,
      });
      persist({ ...current, transactions: next });
      return next.length;
    },
    [isDemo, persist, activeRules],
  );

  const clearTransactions = useCallback(
    (accountId?: string) => {
      if (isDemo) return;
      const current = liveRef.current;
      const removed = accountId
        ? current.transactions.filter((t) => t.accountId === accountId)
        : current.transactions;
      persist(
        {
          ...current,
          transactions: accountId
            ? current.transactions.filter((t) => t.accountId !== accountId)
            : [],
        },
        { removedIds: removed.map((t) => t.id) },
      );
    },
    [isDemo, persist],
  );

  const clearLiveBanking = useCallback(() => {
    if (isDemo) return;
    const empty = emptyBankingBook();
    liveRef.current = empty;
    clearBankingBook();
    setLive(empty);
  }, [isDemo]);

  const value = useMemo(
    () => ({
      book,
      bankLines,
      getCashflowDedupe,
      csvImport,
      startCsvImport,
      dismissCsvImport,
      isReadOnly,
      upsertAccount,
      removeAccount,
      addTransactions,
      updateTransaction,
      replaceTransactions,
      removeTransaction,
      recategoriseAllTransactions,
      clearTransactions,
      clearLiveBanking,
    }),
    [
      book,
      bankLines,
      getCashflowDedupe,
      csvImport,
      startCsvImport,
      dismissCsvImport,
      isReadOnly,
      upsertAccount,
      removeAccount,
      addTransactions,
      updateTransaction,
      replaceTransactions,
      removeTransaction,
      recategoriseAllTransactions,
      clearTransactions,
      clearLiveBanking,
    ],
  );

  return (
    <BankingContext.Provider value={value}>{children}</BankingContext.Provider>
  );
}

export function useBanking(): BankingContextValue {
  const ctx = useContext(BankingContext);
  if (!ctx) throw new Error("useBanking must be used within BankingProvider");
  return ctx;
}
