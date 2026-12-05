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
  buildDemoTaxHousehold,
  buildTaxForesightReport,
  emptyTaxHousehold,
  type TaxForesightReport,
  type TaxHouseholdInputs,
  type TaxPersonInputs,
} from "@investment-tracker/core";
import {
  clearTaxHousehold,
  loadTaxHousehold,
  saveTaxHousehold,
} from "@/features/tax/lib/taxStore";
import { useBagReload } from "@/features/sync/useBagReload";
import { useAppMode } from "@/features/settings/state/AppModeContext";

type TaxContextValue = {
  inputs: TaxHouseholdInputs;
  report: TaxForesightReport;
  isReadOnly: boolean;
  setInputs: (next: TaxHouseholdInputs) => void;
  updatePerson: (person: TaxPersonInputs) => void;
  toggleChecklist: (id: string) => void;
  clearLiveTax: () => void;
};

const TaxContext = createContext<TaxContextValue | null>(null);

export function TaxProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useAppMode();
  const [live, setLive] = useState<TaxHouseholdInputs>(() => loadTaxHousehold());
  const liveRef = useRef(live);
  liveRef.current = live;

  useBagReload(["wealth-os-tax-v1"], loadTaxHousehold, liveRef, setLive);

  const demo = useMemo(() => (isDemo ? buildDemoTaxHousehold() : null), [isDemo]);
  const inputs = demo ?? live;
  const isReadOnly = isDemo;
  const report = useMemo(() => buildTaxForesightReport(inputs), [inputs]);

  const setInputs = useCallback(
    (next: TaxHouseholdInputs) => {
      if (isDemo) return;
      liveRef.current = next;
      saveTaxHousehold(next);
      setLive(next);
    },
    [isDemo],
  );

  const updatePerson = useCallback(
    (person: TaxPersonInputs) => {
      if (isDemo) return;
      const current = liveRef.current;
      const next: TaxHouseholdInputs = {
        ...current,
        byPerson: current.byPerson.map((p) =>
          p.person === person.person ? person : p,
        ),
      };
      liveRef.current = next;
      saveTaxHousehold(next);
      setLive(next);
    },
    [isDemo],
  );

  const toggleChecklist = useCallback(
    (id: string) => {
      if (isDemo) return;
      const current = liveRef.current;
      const done = new Set(current.checklistDone);
      if (done.has(id)) done.delete(id);
      else done.add(id);
      const next = { ...current, checklistDone: [...done] };
      liveRef.current = next;
      saveTaxHousehold(next);
      setLive(next);
    },
    [isDemo],
  );

  const clearLiveTax = useCallback(() => {
    if (isDemo) return;
    clearTaxHousehold();
    const empty = emptyTaxHousehold();
    liveRef.current = empty;
    setLive(empty);
  }, [isDemo]);

  const value = useMemo(
    () => ({
      inputs,
      report,
      isReadOnly,
      setInputs,
      updatePerson,
      toggleChecklist,
      clearLiveTax,
    }),
    [
      inputs,
      report,
      isReadOnly,
      setInputs,
      updatePerson,
      toggleChecklist,
      clearLiveTax,
    ],
  );

  return <TaxContext.Provider value={value}>{children}</TaxContext.Provider>;
}

export function useTax(): TaxContextValue {
  const ctx = useContext(TaxContext);
  if (!ctx) throw new Error("useTax must be used within TaxProvider");
  return ctx;
}
