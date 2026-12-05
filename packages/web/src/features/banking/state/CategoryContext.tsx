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
  addLearnedRule,
  allCategoryNames,
  applyCategoryToIds,
  buildActiveCategoryRules,
  deleteCustomCategoryMoving,
  emptyCategoryBook,
  mergeCustomCategory,
  newCategoryId,
  previewCategoryApply,
  remapCategoryNameInBook,
  removeLearnedRule,
  renameOrMergeCustomCategory,
  resolveCategoryKinds,
  setBuiltinKeywords,
  upsertCustomCategory,
  type CategoryBook,
  type CategoryDef,
  type CategoryMoveResult,
  type CategoryRule,
  type LearnedCategoryRule,
  type MatchMode,
  type BankTransaction,
  type CategoryApplyPreview,
} from "@investment-tracker/core";
import {
  clearCategoryBook,
  loadCategoryBook,
  saveCategoryBook,
} from "@/features/banking/lib/categoryStore";
import { useBagReload } from "@/features/sync/useBagReload";
import { useAppMode } from "@/features/settings/state/AppModeContext";

type CategoryContextValue = {
  book: CategoryBook;
  isReadOnly: boolean;
  categoryNames: string[];
  activeRules: CategoryRule[];
  upsertCategory: (def: Omit<CategoryDef, "builtin"> & { builtin?: boolean }) => void;
  /** Rename; auto-merges when the new name already exists. */
  renameCategory: (id: string, newName: string) => CategoryMoveResult | null;
  /** Merge a custom category into a built-in or another custom. */
  mergeCategory: (id: string, targetName: string) => CategoryMoveResult | null;
  /** Delete custom category; remaps learned rules to moveTo (default Other). */
  deleteCategoryMoving: (
    id: string,
    moveTo?: string,
  ) => CategoryMoveResult | null;
  /** Remap an orphan / stray label in the book (learned rules). */
  remapOrphanCategory: (from: string, to: string) => CategoryMoveResult | null;
  updateBuiltinKeywords: (name: string, keywords: string[]) => void;
  addRule: (rule: Omit<LearnedCategoryRule, "id" | "createdAt">) => void;
  removeRule: (id: string) => void;
  /** Preview + apply category to similar txns (or source only); returns applied count */
  applyCategoryWithPreview: (args: {
    txns: BankTransaction[];
    source: BankTransaction;
    category: string;
    mode: MatchMode;
    pattern: string;
    saveAsRule: boolean;
    /** When true, only the source transaction is updated (no bulk similar). */
    onlySource?: boolean;
    persistTxns: (next: BankTransaction[]) => void;
  }) => { applied: number; preview: CategoryApplyPreview };
  preview: (
    txns: BankTransaction[],
    source: BankTransaction,
    category: string,
    mode: MatchMode,
    pattern: string,
  ) => CategoryApplyPreview;
  clearLiveCategories: () => void;
};

const CategoryContext = createContext<CategoryContextValue | null>(null);

export function CategoryProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const [live, setLive] = useState<CategoryBook>(() => loadCategoryBook());
  const liveRef = useRef(live);
  liveRef.current = live;

  useBagReload(["wealth-os-categories-v1"], loadCategoryBook, liveRef, setLive);

  const demo = useMemo(() => (isDemo ? emptyCategoryBook() : null), [isDemo]);
  const book = demo ?? live;
  const isReadOnly = isDemo;

  const persist = useCallback(
    (
      next: CategoryBook,
      edit?: { removedIds?: string[]; restoredIds?: string[] },
    ) => {
      if (isDemo) return;
      liveRef.current = next;
      saveCategoryBook(next, edit);
      setLive(next);
    },
    [isDemo],
  );

  const categoryNames = useMemo(() => allCategoryNames(book), [book]);
  const activeRules = useMemo(() => buildActiveCategoryRules(book), [book]);

  const upsertCategory = useCallback(
    (def: Omit<CategoryDef, "builtin"> & { builtin?: boolean }) => {
      if (isDemo) return;
      persist(
        upsertCustomCategory(liveRef.current, {
          ...def,
          id: def.id || newCategoryId(),
        }),
      );
    },
    [isDemo, persist],
  );

  const renameCategory = useCallback(
    (id: string, newName: string): CategoryMoveResult | null => {
      if (isDemo) return null;
      const result = renameOrMergeCustomCategory(liveRef.current, id, newName);
      if (result.outcome === "noop") return result;
      persist(result.book, {
        removedIds: result.removedIds.length ? result.removedIds : undefined,
      });
      return result;
    },
    [isDemo, persist],
  );

  const mergeCategory = useCallback(
    (id: string, targetName: string): CategoryMoveResult | null => {
      if (isDemo) return null;
      const result = mergeCustomCategory(liveRef.current, id, targetName);
      if (result.outcome === "noop") return result;
      persist(result.book, {
        removedIds: result.removedIds.length ? result.removedIds : undefined,
      });
      return result;
    },
    [isDemo, persist],
  );

  const deleteCategoryMoving = useCallback(
    (id: string, moveTo = "Other"): CategoryMoveResult | null => {
      if (isDemo) return null;
      const result = deleteCustomCategoryMoving(liveRef.current, id, moveTo);
      if (result.outcome === "noop") return result;
      persist(result.book, {
        removedIds: result.removedIds.length ? result.removedIds : undefined,
      });
      return result;
    },
    [isDemo, persist],
  );

  const remapOrphanCategory = useCallback(
    (from: string, to: string): CategoryMoveResult | null => {
      if (isDemo) return null;
      const result = remapCategoryNameInBook(liveRef.current, from, to);
      if (result.outcome === "noop") return result;
      persist(result.book);
      return result;
    },
    [isDemo, persist],
  );

  const updateBuiltinKeywords = useCallback(
    (name: string, keywords: string[]) => {
      if (isDemo) return;
      persist(setBuiltinKeywords(liveRef.current, name, keywords));
    },
    [isDemo, persist],
  );

  const addRule = useCallback(
    (rule: Omit<LearnedCategoryRule, "id" | "createdAt">) => {
      if (isDemo) return;
      persist(addLearnedRule(liveRef.current, rule));
    },
    [isDemo, persist],
  );

  const removeRule = useCallback(
    (id: string) => {
      if (isDemo) return;
      persist(removeLearnedRule(liveRef.current, id), { removedIds: [id] });
    },
    [isDemo, persist],
  );

  const preview = useCallback(
    (
      txns: BankTransaction[],
      source: BankTransaction,
      category: string,
      mode: MatchMode,
      pattern: string,
    ) => previewCategoryApply(txns, source, category, mode, pattern),
    [],
  );

  const applyCategoryWithPreview = useCallback(
    (args: {
      txns: BankTransaction[];
      source: BankTransaction;
      category: string;
      mode: MatchMode;
      pattern: string;
      saveAsRule: boolean;
      onlySource?: boolean;
      persistTxns: (next: BankTransaction[]) => void;
    }) => {
      const p = previewCategoryApply(
        args.txns,
        args.source,
        args.category,
        args.mode,
        args.pattern,
      );
      if (isDemo) return { applied: 0, preview: p };

      const ids = args.onlySource
        ? new Set([args.source.id])
        : new Set(p.matches.map((t) => t.id));
      args.persistTxns(applyCategoryToIds(args.txns, ids, args.category));

      // Never learn a bulk rule from a one-off single-txn apply
      if (args.saveAsRule && !args.onlySource) {
        const current = liveRef.current;
        const kinds = resolveCategoryKinds(current, args.category);
        persist(
          addLearnedRule(current, {
            category: args.category,
            mode: args.mode,
            pattern: p.pattern,
            kindOut: kinds.kindOut,
            kindIn: kinds.kindIn,
            lastAppliedCount: ids.size,
          }),
        );
      }
      return {
        applied: ids.size,
        preview: args.onlySource
          ? {
              ...p,
              matches: [args.source],
              matchCount: 1,
              willChange:
                (args.source.category ?? "Other") === args.category ? 0 : 1,
              alreadyCategory:
                (args.source.category ?? "Other") === args.category ? 1 : 0,
            }
          : p,
      };
    },
    [isDemo, persist],
  );

  const clearLiveCategories = useCallback(() => {
    if (isDemo) return;
    clearCategoryBook();
    const empty = emptyCategoryBook();
    liveRef.current = empty;
    setLive(empty);
  }, [isDemo]);

  const value = useMemo(
    () => ({
      book,
      isReadOnly,
      categoryNames,
      activeRules,
      upsertCategory,
      renameCategory,
      mergeCategory,
      deleteCategoryMoving,
      remapOrphanCategory,
      updateBuiltinKeywords,
      addRule,
      removeRule,
      applyCategoryWithPreview,
      preview,
      clearLiveCategories,
    }),
    [
      book,
      isReadOnly,
      categoryNames,
      activeRules,
      upsertCategory,
      renameCategory,
      mergeCategory,
      deleteCategoryMoving,
      remapOrphanCategory,
      updateBuiltinKeywords,
      addRule,
      removeRule,
      applyCategoryWithPreview,
      preview,
      clearLiveCategories,
    ],
  );

  return (
    <CategoryContext.Provider value={value}>{children}</CategoryContext.Provider>
  );
}

export function useCategories(): CategoryContextValue {
  const ctx = useContext(CategoryContext);
  if (!ctx) throw new Error("useCategories must be used within CategoryProvider");
  return ctx;
}
