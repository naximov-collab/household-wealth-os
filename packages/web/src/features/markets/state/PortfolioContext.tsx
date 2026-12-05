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
import { ENGINE_VERSION, type ValidationIssue } from "@investment-tracker/engine";
import { rebuildBookFromHistory } from "@/features/markets/lib/rebuildBook";
import { clearOwnerHistory, clearHistoryFile } from "@/features/markets/lib/historyStore";
import {
  clearSnapshot,
  loadSnapshot,
  saveSnapshot,
  syncSnapshotToApi,
} from "@/features/markets/lib/portfolioStore";
import {
  adjustmentSizeState,
  applyHoldingSizeOverride,
  emptyOverridesFile,
  loadHoldingOverrides,
  removeHoldingOverride,
  saveHoldingOverrides,
  sizeAdjustmentReviews,
  stampSizeBaseline,
  upsertHoldingOverride,
  type HoldingOverride,
  type HoldingOverridesFile,
} from "@/features/markets/lib/holdingOverrides";
import {
  holdingKey,
  isOpenHolding,
  type OwnerTag,
  type PortfolioSnapshot,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";
import {
  buildPriceBook,
  mergePriceMarks,
  unpricedLines,
  type PriceBook,
} from "@/features/markets/lib/prices";
import { onBagsChange } from "@/features/sync/bagStore";
import { buildDemoPortfolioSnapshot } from "@/features/markets/data/demoPortfolio";
import { useAppMode } from "@/features/settings/state/AppModeContext";

export type OwnerFilter = "ALL" | OwnerTag;

/** Result of a price refresh (for toasts / UI feedback). */
type PriceRefreshResult = {
  ok: boolean;
  /** Open lines that received a market value */
  priced: number;
  /** Open lines in the book */
  openCount: number;
  missingTickers: number;
  errors: string[];
  title: string;
  detail: string;
};

interface PortfolioContextValue {
  snapshot: PortfolioSnapshot | null;
  loading: boolean;
  importing: boolean;
  pricing: boolean;
  error: string | null;
  warnings: string[];
  validationIssues: ValidationIssue[];
  priceErrors: string[];
  lastSyncError: string | null;
  ownerFilter: OwnerFilter;
  setOwnerFilter: (f: OwnerFilter) => void;
  /** Holdings after owner filter */
  filteredHoldings: TaggedHolding[];
  openHoldings: TaggedHolding[];
  pricesAsOf: string | null;
  totalMarketValue: number | null;
  totalUnrealised: number | null;
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  gbpPriceOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  importFile: (
    file: File,
    owner: OwnerTag,
    mode?: "incremental" | "replace",
    opts?: { csvAccount?: "ISA" | "SIPP"; notes?: string[] },
  ) => Promise<void>;
  clear: () => void;
  clearOwner: (owner: OwnerTag) => void;
  lastIncremental?: {
    owner: OwnerTag;
    added: number;
    skipped: number;
    historyTotal: number;
  } | null;
  refreshFromApi: () => Promise<void>;
  refreshPrices: () => Promise<PriceRefreshResult>;
  /** Manual ticker / qty / mark corrections */
  holdingOverrides: HoldingOverridesFile;
  saveHoldingOverride: (o: HoldingOverride) => void;
  clearHoldingOverride: (key: string) => void;
  getHoldingOverride: (key: string) => HoldingOverride | undefined;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

/**
 * Rebuild a stored book made with older engine rules (ENGINE_VERSION) and save
 * it with a fresh clock, so it wins the merge on every device. Returns the
 * saved book, or null when nothing changed (already current, no history, or
 * the rebuild failed — logged, and the old book stays in use).
 */
function upgradeStoredBook(stored: PortfolioSnapshot): PortfolioSnapshot | null {
  if ((stored.engineVersion ?? 1) >= ENGINE_VERSION || stored.holdings.length === 0) {
    return null;
  }
  try {
    const rebuilt = rebuildBookFromHistory(stored);
    if (!rebuilt) {
      console.warn("Portfolio: no HL history on this device to rebuild the book from");
      return null;
    }
    saveSnapshot(rebuilt);
    // Read back the saved copy: it carries the new clock, which a later
    // price save (which keeps the clock) must not roll back.
    return loadSnapshot() ?? rebuilt;
  } catch (e) {
    console.error("Portfolio: rebuilding the book with the current rules failed", e);
    return null;
  }
}

function applyPriceBook(
  snap: PortfolioSnapshot,
  book: PriceBook,
  overrides: HoldingOverridesFile,
): PortfolioSnapshot {
  // Merge, never replace: a line this fetch missed keeps its last mark.
  const marks = mergePriceMarks(snap.holdings, snap, book, overrides);
  return {
    ...snap,
    marketValues: marks.marketValues,
    gbpPerShare: marks.gbpPerShare,
    // A run that fetched no quote does not make the kept marks fresh.
    pricesAsOf:
      Object.keys(book.byTicker).length > 0 ? book.asOf : (snap.pricesAsOf ?? book.asOf),
    fx: book.fx,
  };
}

function openKeys(snap: PortfolioSnapshot): string {
  return snap.holdings
    .filter(isOpenHolding)
    .map((h) => holdingKey(h.owner, h.account, h.stock))
    .sort()
    .join("\n");
}

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot | null>(null);
  /** Price refresh must not resurrect a cleared/replaced book from a stale snap. */
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  /** Lets a finished price run start a follow-up run for late-arriving lines. */
  const refreshPricesForRef = useRef<
    | ((snap: PortfolioSnapshot, opts?: { followUp?: boolean }) => Promise<PriceRefreshResult>)
    | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>(
    [],
  );
  const [priceErrors, setPriceErrors] = useState<string[]>([]);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<OwnerFilter>("ALL");
  const [lastIncremental, setLastIncremental] = useState<{
    owner: OwnerTag;
    added: number;
    skipped: number;
    historyTotal: number;
  } | null>(null);
  const [holdingOverrides, setHoldingOverrides] =
    useState<HoldingOverridesFile>(() =>
      isDemo ? emptyOverridesFile() : loadHoldingOverrides(),
    );

  useEffect(() => {
    if (isDemo) return;
    const snapshotKeys = ["hl-portfolio-snapshot-v2", "hl-portfolio-snapshot-v1"];
    return onBagsChange(
      ["wealth-os-holding-overrides-v1", ...snapshotKeys],
      (changed) => {
        const touched = (k: string) => !changed || changed.includes(k);
        if (touched("wealth-os-holding-overrides-v1")) {
          setHoldingOverrides(loadHoldingOverrides());
        }
        if (snapshotKeys.some(touched)) {
          const next = loadSnapshot();
          if (next) {
            snapshotRef.current = next;
            setSnapshot(next);
          }
        }
      },
    );
  }, [isDemo]);

  const refreshPricesFor = useCallback(
    async (
      snap: PortfolioSnapshot,
      opts?: { followUp?: boolean },
    ): Promise<PriceRefreshResult> => {
      // One follow-up run at most, so a line that never prices cannot loop.
      const followUp = (next: PortfolioSnapshot) => {
        if (opts?.followUp) return;
        window.setTimeout(
          () => void refreshPricesForRef.current?.(next, { followUp: true }),
          0,
        );
      };
      if (isDemo) {
        return {
          ok: true,
          priced: 0,
          openCount: snap.holdings.filter(isOpenHolding).length,
          missingTickers: 0,
          errors: [],
          title: "Demo prices",
          detail: "Demo uses the sample book, not live marks.",
        };
      }
      setPricing(true);
      setPriceErrors([]);
      const ovr = loadHoldingOverrides();
      setHoldingOverrides(ovr);
      const openCount = snap.holdings.filter(isOpenHolding).length;
      try {
        const book = await buildPriceBook(snap.holdings, ovr);
        const current = snapshotRef.current;
        if (!current) {
          return {
            ok: false,
            priced: 0,
            openCount,
            missingTickers: 0,
            errors: ["Portfolio cleared while pricing"],
            title: "Nothing to refresh",
            detail: "The book was cleared during the price fetch.",
          };
        }
        // Same book only — a mid-flight import must not get the old snap's marks
        // (and must not be replaced by the stale snap holdings).
        if (current.importedAt !== snap.importedAt) {
          followUp(current);
          return {
            ok: false,
            priced: 0,
            openCount: current.holdings.filter(isOpenHolding).length,
            missingTickers: 0,
            errors: ["Portfolio replaced while pricing"],
            title: "Book changed while pricing",
            detail: "An import finished during the refresh, so the new book is being priced.",
          };
        }
        const next = applyPriceBook(current, book, ovr);
        snapshotRef.current = next;
        saveSnapshot(next, { bumpClock: false });
        setSnapshot(next);
        // Holdings that arrived while this fetch ran (a sync, a rebuild) were
        // not in it: price them now rather than leave them without a value.
        if (
          openKeys(current) !== openKeys(snap) &&
          unpricedLines(next.holdings, next.marketValues, ovr).length > 0
        ) {
          followUp(next);
        }
        const msgs = [
          ...book.errors,
          ...book.missing.map((s) => `No ticker map: ${s}`),
        ];
        setPriceErrors(msgs);
        void syncSnapshotToApi(next);

        let priced = 0;
        for (const h of current.holdings) {
          if (!isOpenHolding(h)) continue;
          const k = holdingKey(h.owner, h.account, h.stock);
          if (book.marketValues[k] != null) priced++;
        }

        const missingTickers = book.missing.length;
        const hardFail = priced === 0 && openCount > 0;
        const partial = msgs.length > 0 && priced > 0;

        let title: string;
        let detail: string;
        if (openCount === 0) {
          title = "No open holdings to price";
          detail = "Import an HL book first, or check owner filter.";
        } else if (hardFail) {
          title = "Price refresh failed";
          detail =
            msgs.slice(0, 3).join(" · ") ||
            "Could not fetch any live marks. Check network or API.";
        } else if (partial) {
          title = "Prices updated (with notes)";
          detail = `Priced ${priced} of ${openCount} open lines. ${msgs.slice(0, 2).join(" · ")}`;
        } else {
          title = "Prices updated";
          detail = `Live marks applied to ${priced} open holding${priced === 1 ? "" : "s"}.`;
        }

        return {
          ok: !hardFail,
          priced,
          openCount,
          missingTickers,
          errors: msgs,
          title,
          detail,
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setPriceErrors([msg]);
        return {
          ok: false,
          priced: 0,
          openCount,
          missingTickers: 0,
          errors: [msg],
          title: "Price refresh failed",
          detail: msg,
        };
      } finally {
        setPricing(false);
      }
    },
    [isDemo],
  );
  refreshPricesForRef.current = refreshPricesFor;

  useEffect(() => {
    if (isDemo) {
      setSnapshot(buildDemoPortfolioSnapshot());
      setHoldingOverrides(emptyOverridesFile());
      setLoading(false);
      setPricing(false);
      return;
    }
    setHoldingOverrides(loadHoldingOverrides());
    let cancelled = false;
    const stored = loadSnapshot();
    if (stored) {
      // A book computed with older engine rules is rebuilt once from the HL
      // history on this device, here and now (no separate download that can
      // be dropped), then priced so values follow the new counts.
      const upgraded = upgradeStoredBook(stored);
      const local = upgraded ?? stored;
      snapshotRef.current = local;
      setSnapshot(local);
      setLoading(false);
      const stale =
        upgraded != null ||
        !local.pricesAsOf ||
        unpricedLines(local.holdings, local.marketValues, loadHoldingOverrides())
          .length > 0 ||
        Date.now() - new Date(local.pricesAsOf).getTime() > 15 * 60 * 1000;
      if (stale && local.holdings.some(isOpenHolding)) {
        const later =
          typeof window !== "undefined" && "requestIdleCallback" in window
            ? (cb: () => void) =>
                window.requestIdleCallback(cb, { timeout: 4000 })
            : (cb: () => void) => window.setTimeout(cb, 800);
        later(() => {
          if (!cancelled) void refreshPricesFor(local);
        });
      }
    } else {
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [isDemo, refreshPricesFor]);

  const importFile = useCallback(
    async (
      file: File,
      owner: OwnerTag,
      mode: "incremental" | "replace" = "incremental",
      opts?: { csvAccount?: "ISA" | "SIPP"; notes?: string[] },
    ) => {
      if (isDemo) return;
      setImporting(true);
      setError(null);
      setWarnings([]);
      setValidationIssues([]);
      setLastSyncError(null);
      setLastIncremental(null);
      const { importHlExcelFile, ImportValidationError } = await import(
        "@/features/markets/lib/importHl"
      );
      try {
        const {
          snapshot: next,
          warnings: w,
          issues,
          incremental,
        } = await importHlExcelFile(file, {
          owner,
          existingSnapshot: snapshotRef.current,
          mode,
          rejectDuplicateFile: false,
          csvAccount: opts?.csvAccount,
        });
        const review = sizeAdjustmentReviews(next.holdings, loadHoldingOverrides());
        for (const message of opts?.notes ?? []) {
          issues.push({ severity: "warning", code: "UPLOAD_CONFIRM", message });
          w.push(message);
        }
        for (const message of review.map((r) => r.message)) {
          issues.push({ severity: "warning", code: "STALE_ADJUSTMENT", message });
          w.push(message);
        }
        snapshotRef.current = next;
        saveSnapshot(next);
        setSnapshot(next);
        setWarnings(w);
        setValidationIssues(issues);
        if (incremental) {
          setLastIncremental({
            owner,
            added: incremental.added,
            skipped: incremental.skippedDuplicates,
            historyTotal: incremental.historyTotal,
          });
        }
        const { afterBookImport } = await import(
          "@/features/markets/lib/afterBookImport"
        );
        afterBookImport(next);
        const sync = await syncSnapshotToApi(next);
        if (!sync.ok) setLastSyncError(sync.error ?? "Sync failed");
        await refreshPricesFor(next);
      } catch (e) {
        if (e instanceof ImportValidationError) {
          setError(e.message);
          setValidationIssues(e.issues);
          setWarnings(
            e.issues
              .filter((i) => i.severity === "warning")
              .map((i) => i.message),
          );
        } else {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        setImporting(false);
      }
    },
    [isDemo, refreshPricesFor],
  );

  const clear = useCallback(() => {
    if (isDemo) return;
    clearSnapshot();
    clearHistoryFile();
    snapshotRef.current = null;
    setSnapshot(null);
    setWarnings([]);
    setValidationIssues([]);
    setError(null);
    setPriceErrors([]);
    setLastIncremental(null);
  }, [isDemo]);

  const clearOwner = useCallback(
    (owner: OwnerTag) => {
      if (isDemo) return;
      clearOwnerHistory(owner);
      const current = snapshotRef.current;
      if (!current) return;
      const holdings = current.holdings.filter((h) => h.owner !== owner);
      if (holdings.length === 0) {
        clear();
        return;
      }
      const sources = (current.sources ?? []).filter((s) => s.owner !== owner);
      const transactionCount = holdings.reduce((s, h) => s + h.tradeCount, 0);
      const open = holdings.filter(isOpenHolding);
      const next: PortfolioSnapshot = {
        ...current,
        version: 2,
        holdings,
        sources,
        transactionCount,
        openCount: open.length,
        summary: {
          totalRealizedPnl: Math.round(
            holdings.reduce((s, h) => s + h.realizedPnl, 0) * 100,
          ) / 100,
          totalHeldCost: Math.round(
            open.reduce((s, h) => s + h.heldCost, 0) * 100,
          ) / 100,
          openPositions: open.length,
          lines: holdings.length,
        },
        importedAt: new Date().toISOString(),
      };
      snapshotRef.current = next;
      saveSnapshot(next);
      setSnapshot(next);
    },
    [isDemo, clear],
  );

  const refreshFromApi = useCallback(async () => {
    if (isDemo) return;
    const local = loadSnapshot();
    if (local) {
      snapshotRef.current = local;
      setSnapshot(local);
    }
  }, [isDemo]);

  const refreshPrices = useCallback(async (): Promise<PriceRefreshResult> => {
    if (!snapshot) {
      return {
        ok: false,
        priced: 0,
        openCount: 0,
        missingTickers: 0,
        errors: ["No portfolio loaded"],
        title: "Nothing to refresh",
        detail: "Import a Hargreaves Lansdown export on Capture first.",
      };
    }
    return refreshPricesFor(snapshot);
  }, [snapshot, refreshPricesFor]);

  const filteredHoldings = useMemo(() => {
    if (!snapshot) return [];
    if (ownerFilter === "ALL") return snapshot.holdings;
    return snapshot.holdings.filter((h) => h.owner === ownerFilter);
  }, [snapshot, ownerFilter]);

  const openHoldings = useMemo(() => {
    const omap = new Map(
      holdingOverrides.overrides.map((o) => [o.key, o] as const),
    );
    return filteredHoldings
      .map((h) =>
        applyHoldingSizeOverride(
          h,
          omap.get(holdingKey(h.owner, h.account, h.stock)),
        ),
      )
      .filter(isOpenHolding);
  }, [filteredHoldings, holdingOverrides]);

  const marketValueOf = useCallback(
    (owner: string, account: string, stock: string) => {
      const key = holdingKey(owner, account, stock);
      const o = holdingOverrides.overrides.find((x) => x.key === key);
      if (o?.marketValueGbp != null && o.marketValueGbp > 0) {
        return o.marketValueGbp;
      }
      const v = snapshot?.marketValues?.[key];
      return v == null ? null : v;
    },
    [snapshot, holdingOverrides],
  );

  const gbpPriceOf = useCallback(
    (owner: string, account: string, stock: string) => {
      const key = holdingKey(owner, account, stock);
      const o = holdingOverrides.overrides.find((x) => x.key === key);
      const engine = snapshot?.holdings.find(
        (h) => holdingKey(h.owner, h.account, h.stock) === key,
      );
      if (o?.gbpPerShare != null && o.gbpPerShare > 0) return o.gbpPerShare;
      if (o?.marketValueGbp != null && o.marketValueGbp > 0) {
        const qty =
          adjustmentSizeState(engine, o) === "applied" &&
          o.heldQty != null &&
          o.heldQty > 0
            ? o.heldQty
            : engine?.heldQty;
        if (qty != null && qty > 0) return o.marketValueGbp / qty;
      }
      const v = snapshot?.gbpPerShare?.[key];
      return v == null ? null : v;
    },
    [snapshot, holdingOverrides],
  );

  const totalMarketValue = useMemo(() => {
    if (!snapshot?.marketValues && holdingOverrides.overrides.length === 0) {
      return null;
    }
    let sum = 0;
    let any = false;
    for (const h of openHoldings) {
      const v = marketValueOf(h.owner, h.account, h.stock);
      // Unpriced lines stay at cost so the total matches the per-owner tiles,
      // net worth and performance, and they add no phantom unrealised loss.
      sum += v ?? h.heldCost;
      if (v != null) any = true;
    }
    return any ? sum : null;
  }, [snapshot, openHoldings, marketValueOf, holdingOverrides]);

  const totalUnrealised = useMemo(() => {
    if (totalMarketValue == null) return null;
    const cost = openHoldings.reduce((s, h) => s + h.heldCost, 0);
    return totalMarketValue - cost;
  }, [totalMarketValue, openHoldings]);

  const saveHoldingOverrideCb = useCallback((o: HoldingOverride) => {
    if (isDemo) return;
    const engine = snapshotRef.current?.holdings.find(
      (h) => holdingKey(h.owner, h.account, h.stock) === o.key,
    );
    const stamped = stampSizeBaseline(o, engine);
    const next = upsertHoldingOverride(loadHoldingOverrides(), stamped);
    saveHoldingOverrides(next, { restoredIds: [o.key] });
    setHoldingOverrides(next);
  }, [isDemo]);

  const clearHoldingOverrideCb = useCallback((key: string) => {
    if (isDemo) return;
    const next = removeHoldingOverride(loadHoldingOverrides(), key);
    saveHoldingOverrides(next, { removedIds: [key] });
    setHoldingOverrides(next);
  }, [isDemo]);

  const getHoldingOverride = useCallback(
    (key: string) => holdingOverrides.overrides.find((o) => o.key === key),
    [holdingOverrides],
  );

  const value = useMemo(
    () => ({
      snapshot,
      loading,
      importing,
      pricing,
      error,
      warnings,
      validationIssues,
      priceErrors,
      lastSyncError,
      ownerFilter,
      setOwnerFilter,
      filteredHoldings,
      openHoldings,
      pricesAsOf: snapshot?.pricesAsOf ?? null,
      totalMarketValue,
      totalUnrealised,
      marketValueOf,
      gbpPriceOf,
      importFile,
      clear,
      clearOwner,
      lastIncremental,
      refreshFromApi,
      refreshPrices,
      holdingOverrides,
      saveHoldingOverride: saveHoldingOverrideCb,
      clearHoldingOverride: clearHoldingOverrideCb,
      getHoldingOverride,
    }),
    [
      snapshot,
      loading,
      importing,
      pricing,
      error,
      warnings,
      validationIssues,
      priceErrors,
      lastSyncError,
      ownerFilter,
      filteredHoldings,
      openHoldings,
      totalMarketValue,
      totalUnrealised,
      marketValueOf,
      gbpPriceOf,
      importFile,
      clear,
      clearOwner,
      lastIncremental,
      refreshFromApi,
      refreshPrices,
      holdingOverrides,
      saveHoldingOverrideCb,
      clearHoldingOverrideCb,
      getHoldingOverride,
    ],
  );

  return (
    <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>
  );
}

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error("usePortfolio must be used within PortfolioProvider");
  return ctx;
}
