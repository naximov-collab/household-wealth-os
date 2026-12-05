import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { DataMode } from "@investment-tracker/core";

/** Per-device only — never included in shared multi-device disk bags. */
const MODE_KEY = "wealth-os-data-mode";

function loadMode(): DataMode {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (raw === "demo" || raw === "live") return raw;
    // Persist default so shared-disk merge cannot inject "demo" into a blank key
    localStorage.setItem(MODE_KEY, "live");
  } catch {
    /* ignore */
  }
  return "live";
}

type AppModeContextValue = {
  dataMode: DataMode;
  isDemo: boolean;
  setDataMode: (mode: DataMode) => void;
  toggleDemo: () => void;
};

const AppModeContext = createContext<AppModeContextValue | null>(null);

export function AppModeProvider({ children }: { children: ReactNode }) {
  const [dataMode, setDataModeState] = useState<DataMode>(() => loadMode());

  // Re-assert mode if something external cleared the key (never auto-switch to demo)
  useEffect(() => {
    try {
      if (localStorage.getItem(MODE_KEY) == null) {
        localStorage.setItem(MODE_KEY, dataMode);
      }
    } catch {
      /* ignore */
    }
  }, [dataMode]);

  const setDataMode = useCallback((mode: DataMode) => {
    setDataModeState(mode);
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleDemo = useCallback(() => {
    setDataMode(dataMode === "demo" ? "live" : "demo");
  }, [dataMode, setDataMode]);

  const value = useMemo(
    () => ({
      dataMode,
      isDemo: dataMode === "demo",
      setDataMode,
      toggleDemo,
    }),
    [dataMode, setDataMode, toggleDemo],
  );

  return (
    <AppModeContext.Provider value={value}>{children}</AppModeContext.Provider>
  );
}

export function useAppMode(): AppModeContextValue {
  const ctx = useContext(AppModeContext);
  if (!ctx) throw new Error("useAppMode must be used within AppModeProvider");
  return ctx;
}
