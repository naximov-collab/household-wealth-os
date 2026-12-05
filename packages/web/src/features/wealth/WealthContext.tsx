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
  applyEquityShareMarks,
  buildDemoCryptoPositions,
  buildDemoEquityGrants,
  buildDemoLiabilities,
  buildDemoPrivateHoldings,
  buildDemoProperties,
  cryptoPositionsToNetWorthLines,
  equityGrantsToNetWorthLines,
  liabilitiesToNetWorthLines,
  privateHoldingsToNetWorthLines,
  propertiesToNetWorthLines,
  reconcilePropertyDebtLinks,
  syncLinksAfterLiabilityRemove,
  syncLinksAfterLiabilityUpsert,
  syncLinksAfterPropertyRemove,
  syncLinksAfterPropertyUpsert,
  type CryptoPosition,
  type EquityGrant,
  type LiabilityRecord,
  type NetWorthLine,
  type PrivateHolding,
  type PropertyRecord,
  currentDate,
} from "@investment-tracker/core";
import {
  clearCryptoPositions,
  loadCryptoPositions,
  saveCryptoPositions,
} from "@/features/crypto/lib/cryptoStore";
import {
  clearEquityGrants,
  loadEquityGrants,
  saveEquityGrants,
} from "@/features/equity/lib/equityStore";
import { loadLiabilities, saveLiabilities } from "@/features/debts/lib/liabilityStore";
import {
  clearPrivateHoldings,
  loadPrivateHoldings,
  savePrivateHoldings,
} from "@/features/private/lib/privateStore";
import {
  applyCryptoPrices,
  refreshCryptoPositionPrices,
  type CryptoPriceResult,
} from "@/features/crypto/lib/cryptoPrices";
import {
  refreshEquityGrantPrices,
  type EquityPriceResult,
} from "@/features/equity/lib/equityPrices";
import { loadProperties, saveProperties } from "@/features/property/lib/propertyStore";
import { onBagsChange } from "@/features/sync/bagStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";

type WealthContextValue = {
  properties: PropertyRecord[];
  liabilities: LiabilityRecord[];
  equityGrants: EquityGrant[];
  privateHoldings: PrivateHolding[];
  cryptoPositions: CryptoPosition[];
  propertyLines: NetWorthLine[];
  liabilityLines: NetWorthLine[];
  equityLines: NetWorthLine[];
  privateLines: NetWorthLine[];
  cryptoLines: NetWorthLine[];
  upsertProperty: (p: PropertyRecord) => void;
  removeProperty: (id: string) => void;
  upsertLiability: (l: LiabilityRecord) => void;
  removeLiability: (id: string) => void;
  upsertEquityGrant: (g: EquityGrant) => void;
  removeEquityGrant: (id: string) => void;
  upsertPrivateHolding: (h: PrivateHolding) => void;
  removePrivateHolding: (id: string) => void;
  upsertCrypto: (p: CryptoPosition) => void;
  removeCrypto: (id: string) => void;
  /** Pull live GBP marks for crypto (Yahoo); no-op in Demo */
  refreshCryptoPrices: () => Promise<CryptoPriceResult>;
  cryptoPricing: boolean;
  /** Pull live £ share marks for equity schemes with a ticker */
  refreshEquityPrices: () => Promise<EquityPriceResult>;
  equityPricing: boolean;
  clearLiveWealth: () => void;
  isReadOnly: boolean;
};

const WealthContext = createContext<WealthContextValue | null>(null);

function loadReconciledWealth(): {
  properties: PropertyRecord[];
  liabilities: LiabilityRecord[];
} {
  const rawP = loadProperties();
  const rawL = loadLiabilities();
  const { properties, liabilities } = reconcilePropertyDebtLinks(rawP, rawL);
  return { properties, liabilities };
}

/** Lazy init once so property + liability bags share the same reconcile pass. */
let _wealthBoot: ReturnType<typeof loadReconciledWealth> | null = null;
function wealthBoot(): ReturnType<typeof loadReconciledWealth> {
  if (!_wealthBoot) _wealthBoot = loadReconciledWealth();
  return _wealthBoot;
}

export function WealthProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const [liveProperties, setLiveProperties] = useState<PropertyRecord[]>(
    () => wealthBoot().properties,
  );
  const [liveLiabilities, setLiveLiabilities] = useState<LiabilityRecord[]>(
    () => wealthBoot().liabilities,
  );
  const [liveEquity, setLiveEquity] = useState<EquityGrant[]>(() =>
    loadEquityGrants(),
  );
  /** Keep mutators / price refresh off stale React closures (same class as banking 0.3.12). */
  const livePropertiesRef = useRef(liveProperties);
  livePropertiesRef.current = liveProperties;
  const liveLiabilitiesRef = useRef(liveLiabilities);
  liveLiabilitiesRef.current = liveLiabilities;
  const liveEquityRef = useRef(liveEquity);
  liveEquityRef.current = liveEquity;
  const [livePrivate, setLivePrivate] = useState<PrivateHolding[]>(() =>
    loadPrivateHoldings(),
  );
  const [liveCrypto, setLiveCrypto] = useState<CryptoPosition[]>(() =>
    loadCryptoPositions(),
  );
  const liveCryptoRef = useRef(liveCrypto);
  liveCryptoRef.current = liveCrypto;
  const [cryptoPricing, setCryptoPricing] = useState(false);
  const [equityPricing, setEquityPricing] = useState(false);

  // Soft rehydrate after multi-device pull (no full page reload). Only reload
  // the bags that actually changed, and skip identical values, so mid-edit
  // screens don't flicker or lose their form state.
  useEffect(() => {
    const keys = [
      "wealth-os-property-v1",
      "wealth-os-liabilities-v1",
      "wealth-os-equity-v1",
      "wealth-os-private-v1",
      "wealth-os-crypto-v1",
    ];
    return onBagsChange(keys, (changedKeys) => {
      const touched = (key: string) => !changedKeys || changedKeys.includes(key);
      const changed = (next: unknown, prev: unknown) =>
        JSON.stringify(next) !== JSON.stringify(prev);
      if (
        touched("wealth-os-property-v1") ||
        touched("wealth-os-liabilities-v1")
      ) {
        // Reload both bags together so reverse mortgage links stay consistent
        const { properties: nextP, liabilities: nextL } =
          loadReconciledWealth();
        setLiveProperties((prev) => {
          if (!changed(nextP, prev)) return prev;
          livePropertiesRef.current = nextP;
          return nextP;
        });
        setLiveLiabilities((prev) => {
          if (!changed(nextL, prev)) return prev;
          liveLiabilitiesRef.current = nextL;
          return nextL;
        });
      }
      if (touched("wealth-os-equity-v1")) {
        const next = loadEquityGrants();
        setLiveEquity((prev) => {
          if (!changed(next, prev)) return prev;
          liveEquityRef.current = next;
          return next;
        });
      }
      if (touched("wealth-os-private-v1")) {
        const next = loadPrivateHoldings();
        setLivePrivate((prev) => (changed(next, prev) ? next : prev));
      }
      if (touched("wealth-os-crypto-v1")) {
        const next = loadCryptoPositions();
        setLiveCrypto((prev) => {
          if (!changed(next, prev)) return prev;
          liveCryptoRef.current = next;
          return next;
        });
      }
    });
  }, []);

  // Demo books are built once per mode switch: fresh objects every render would
  // defeat every downstream useMemo.
  const demo = useMemo(
    () =>
      isDemo
        ? {
            properties: buildDemoProperties(),
            liabilities: buildDemoLiabilities(),
            equityGrants: buildDemoEquityGrants(),
            privateHoldings: buildDemoPrivateHoldings(),
            cryptoPositions: buildDemoCryptoPositions(),
          }
        : null,
    [isDemo],
  );
  const properties = demo?.properties ?? liveProperties;
  const liabilities = demo?.liabilities ?? liveLiabilities;
  const equityGrants = demo?.equityGrants ?? liveEquity;
  const privateHoldings = demo?.privateHoldings ?? livePrivate;
  const cryptoPositions = demo?.cryptoPositions ?? liveCrypto;
  const isReadOnly = isDemo;

  const asOf = currentDate();
  const propertyLines = useMemo(
    () => propertiesToNetWorthLines(properties, asOf),
    [properties, asOf],
  );
  const liabilityLines = useMemo(
    () => liabilitiesToNetWorthLines(liabilities, asOf),
    [liabilities, asOf],
  );
  const equityLines = useMemo(
    () => equityGrantsToNetWorthLines(equityGrants, asOf),
    [equityGrants, asOf],
  );
  const privateLines = useMemo(
    () => privateHoldingsToNetWorthLines(privateHoldings, asOf),
    [privateHoldings, asOf],
  );
  const cryptoLines = useMemo(
    () => cryptoPositionsToNetWorthLines(cryptoPositions, asOf),
    [cryptoPositions, asOf],
  );

  const upsertProperty = useCallback(
    (p: PropertyRecord) => {
      if (isDemo) return;
      const synced = syncLinksAfterPropertyUpsert(
        p,
        livePropertiesRef.current,
        liveLiabilitiesRef.current,
      );
      saveProperties(synced.properties, { restoredIds: [p.id] });
      saveLiabilities(synced.liabilities);
      livePropertiesRef.current = synced.properties;
      liveLiabilitiesRef.current = synced.liabilities;
      setLiveProperties(synced.properties);
      setLiveLiabilities(synced.liabilities);
    },
    [isDemo],
  );

  const removeProperty = useCallback(
    (id: string) => {
      if (isDemo) return;
      const synced = syncLinksAfterPropertyRemove(
        id,
        livePropertiesRef.current,
        liveLiabilitiesRef.current,
      );
      saveProperties(synced.properties, { removedIds: [id] });
      saveLiabilities(synced.liabilities);
      livePropertiesRef.current = synced.properties;
      liveLiabilitiesRef.current = synced.liabilities;
      setLiveProperties(synced.properties);
      setLiveLiabilities(synced.liabilities);
    },
    [isDemo],
  );

  const upsertLiability = useCallback(
    (l: LiabilityRecord) => {
      if (isDemo) return;
      // Linking from Debts must also set property.linkedLiabilityId (equity UI)
      const synced = syncLinksAfterLiabilityUpsert(
        l,
        livePropertiesRef.current,
        liveLiabilitiesRef.current,
      );
      saveProperties(synced.properties);
      saveLiabilities(synced.liabilities, { restoredIds: [l.id] });
      livePropertiesRef.current = synced.properties;
      liveLiabilitiesRef.current = synced.liabilities;
      setLiveProperties(synced.properties);
      setLiveLiabilities(synced.liabilities);
    },
    [isDemo],
  );

  const removeLiability = useCallback(
    (id: string) => {
      if (isDemo) return;
      const synced = syncLinksAfterLiabilityRemove(
        id,
        livePropertiesRef.current,
        liveLiabilitiesRef.current,
      );
      saveProperties(synced.properties);
      saveLiabilities(synced.liabilities, { removedIds: [id] });
      livePropertiesRef.current = synced.properties;
      liveLiabilitiesRef.current = synced.liabilities;
      setLiveProperties(synced.properties);
      setLiveLiabilities(synced.liabilities);
    },
    [isDemo],
  );

  const upsertEquityGrant = useCallback(
    (g: EquityGrant) => {
      if (isDemo) return;
      setLiveEquity((prev) => {
        const next = prev.some((x) => x.id === g.id)
          ? prev.map((x) => (x.id === g.id ? g : x))
          : [...prev, g];
        liveEquityRef.current = next;
        saveEquityGrants(next, { restoredIds: [g.id] });
        return next;
      });
    },
    [isDemo],
  );

  const removeEquityGrant = useCallback(
    (id: string) => {
      if (isDemo) return;
      setLiveEquity((prev) => {
        const next = prev.filter((x) => x.id !== id);
        liveEquityRef.current = next;
        saveEquityGrants(next, { removedIds: [id] });
        return next;
      });
    },
    [isDemo],
  );

  const upsertPrivateHolding = useCallback(
    (h: PrivateHolding) => {
      if (isDemo) return;
      setLivePrivate((prev) => {
        const next = prev.some((x) => x.id === h.id)
          ? prev.map((x) => (x.id === h.id ? h : x))
          : [...prev, h];
        savePrivateHoldings(next, { restoredIds: [h.id] });
        return next;
      });
    },
    [isDemo],
  );

  const removePrivateHolding = useCallback(
    (id: string) => {
      if (isDemo) return;
      setLivePrivate((prev) => {
        const next = prev.filter((x) => x.id !== id);
        savePrivateHoldings(next, { removedIds: [id] });
        return next;
      });
    },
    [isDemo],
  );

  const upsertCrypto = useCallback(
    (p: CryptoPosition) => {
      if (isDemo) return;
      setLiveCrypto((prev) => {
        const next = prev.some((x) => x.id === p.id)
          ? prev.map((x) => (x.id === p.id ? p : x))
          : [...prev, p];
        liveCryptoRef.current = next;
        saveCryptoPositions(next, { restoredIds: [p.id] });
        return next;
      });
    },
    [isDemo],
  );

  const removeCrypto = useCallback(
    (id: string) => {
      if (isDemo) return;
      setLiveCrypto((prev) => {
        const next = prev.filter((x) => x.id !== id);
        liveCryptoRef.current = next;
        saveCryptoPositions(next, { removedIds: [id] });
        return next;
      });
    },
    [isDemo],
  );

  const refreshCryptoPrices = useCallback(async (): Promise<CryptoPriceResult> => {
    if (isDemo) {
      return {
        ok: true,
        priced: 0,
        total: 0,
        byAsset: {},
        asOf: new Date().toISOString(),
        errors: [],
        missing: [],
        title: "Demo mode",
        detail: "Switch to Live to refresh crypto marks.",
        positions: liveCryptoRef.current,
      };
    }
    setCryptoPricing(true);
    try {
      // Always price the latest bag — not a stale useCallback closure.
      const snapshot = liveCryptoRef.current;
      const result = await refreshCryptoPositionPrices(snapshot);
      if (result.priced > 0) {
        // Re-apply marks onto the latest bag (the ref tracks every edit) so a
        // position saved during the fetch is not wiped by the snapshot. The
        // save happens here, not inside a state updater: writing the bag
        // notifies the sync chrome, which must not happen mid-render.
        const prev = liveCryptoRef.current;
        const next = applyCryptoPrices(prev, result.byAsset, result.asOf);
        const changed = next.some(
          (p, i) =>
            p.priceGbp !== prev[i]?.priceGbp ||
            p.markAsOf !== prev[i]?.markAsOf ||
            p.marketValueGbp !== prev[i]?.marketValueGbp,
        );
        if (changed) {
          liveCryptoRef.current = next;
          saveCryptoPositions(next);
          setLiveCrypto(next);
        }
      }
      return { ...result, positions: liveCryptoRef.current };
    } finally {
      setCryptoPricing(false);
    }
  }, [isDemo]);

  const refreshEquityPrices = useCallback(async (): Promise<EquityPriceResult> => {
    if (isDemo) {
      return {
        ok: true,
        priced: 0,
        total: 0,
        byTicker: {},
        asOf: new Date().toISOString(),
        errors: [],
        missing: [],
        title: "Demo mode",
        detail: "Switch to Live to refresh scheme share marks.",
        grants: liveEquityRef.current,
      };
    }
    setEquityPricing(true);
    try {
      // Always price the latest bag — not a stale useCallback closure.
      const snapshot = liveEquityRef.current;
      const result = await refreshEquityGrantPrices(snapshot);
      if (result.priced > 0) {
        // Re-apply marks onto current state so a grant saved during the
        // fetch (e.g. Add grant → auto refresh) is not wiped by the snapshot.
        setLiveEquity((prev) => {
          const next = applyEquityShareMarks(
            prev,
            result.byTicker,
            result.asOf,
          );
          const changed = next.some(
            (g, i) =>
              g.shareMark !== prev[i]?.shareMark ||
              g.markAsOf !== prev[i]?.markAsOf,
          );
          if (!changed) return prev;
          liveEquityRef.current = next;
          saveEquityGrants(next);
          return next;
        });
      }
      return { ...result, grants: liveEquityRef.current };
    } finally {
      setEquityPricing(false);
    }
  }, [isDemo]);

  const clearLiveWealth = useCallback(() => {
    if (isDemo) return;
    saveProperties([]);
    saveLiabilities([]);
    clearEquityGrants();
    clearPrivateHoldings();
    clearCryptoPositions();
    livePropertiesRef.current = [];
    liveLiabilitiesRef.current = [];
    setLiveProperties([]);
    setLiveLiabilities([]);
    liveEquityRef.current = [];
    setLiveEquity([]);
    setLivePrivate([]);
    liveCryptoRef.current = [];
    setLiveCrypto([]);
  }, [isDemo]);

  const value = useMemo(
    () => ({
      properties,
      liabilities,
      equityGrants,
      privateHoldings,
      cryptoPositions,
      propertyLines,
      liabilityLines,
      equityLines,
      privateLines,
      cryptoLines,
      upsertProperty,
      removeProperty,
      upsertLiability,
      removeLiability,
      upsertEquityGrant,
      removeEquityGrant,
      upsertPrivateHolding,
      removePrivateHolding,
      upsertCrypto,
      removeCrypto,
      refreshCryptoPrices,
      cryptoPricing,
      refreshEquityPrices,
      equityPricing,
      clearLiveWealth,
      isReadOnly,
    }),
    [
      properties,
      liabilities,
      equityGrants,
      privateHoldings,
      cryptoPositions,
      propertyLines,
      liabilityLines,
      equityLines,
      privateLines,
      cryptoLines,
      upsertProperty,
      removeProperty,
      upsertLiability,
      removeLiability,
      upsertEquityGrant,
      removeEquityGrant,
      upsertPrivateHolding,
      removePrivateHolding,
      upsertCrypto,
      removeCrypto,
      refreshCryptoPrices,
      cryptoPricing,
      refreshEquityPrices,
      equityPricing,
      clearLiveWealth,
      isReadOnly,
    ],
  );

  return (
    <WealthContext.Provider value={value}>{children}</WealthContext.Provider>
  );
}

export function useWealth(): WealthContextValue {
  const ctx = useContext(WealthContext);
  if (!ctx) throw new Error("useWealth must be used within WealthProvider");
  return ctx;
}
