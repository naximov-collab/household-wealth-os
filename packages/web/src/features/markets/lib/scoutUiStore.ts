/**
 * Scout board prefs — lenses, universe set, last-seen shortlist Fit.
 * Live bag syncs across devices. Demo stays in memory.
 */

import type { ScoutLensId } from "@investment-tracker/engine";
import { defineBag, onBagsChange } from "@/features/sync/bagStore";
import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_SCOUT_LENSES,
  isScoutLensId,
  type ShortlistMemory,
} from "@/features/markets/lib/watchFit";

const SCOUT_UI_KEY = "wealth-os-scout-ui-v1";

type ScoutUiFile = {
  lenses: ScoutLensId[];
  universeSet: string;
  memory: ShortlistMemory | null;
};

function emptyScoutUi(): ScoutUiFile {
  return {
    lenses: [...DEFAULT_SCOUT_LENSES],
    universeSet: "all",
    memory: null,
  };
}

function asLenses(value: unknown): ScoutLensId[] {
  if (!Array.isArray(value)) return [...DEFAULT_SCOUT_LENSES];
  const lenses = value.filter(
    (x): x is ScoutLensId => typeof x === "string" && isScoutLensId(x),
  );
  return lenses.length > 0 ? lenses : [...DEFAULT_SCOUT_LENSES];
}

function asScoreMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isFinite(v)) out[k.toUpperCase()] = v;
  }
  return out;
}

function asMemory(value: unknown): ShortlistMemory | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  if (typeof rec.boardKey !== "string" || typeof rec.currentAsOf !== "string") {
    return null;
  }
  return {
    boardKey: rec.boardKey,
    currentAsOf: rec.currentAsOf,
    currentScores: asScoreMap(rec.currentScores),
    previousAsOf:
      typeof rec.previousAsOf === "string" ? rec.previousAsOf : null,
    previousScores: asScoreMap(rec.previousScores),
  };
}

function readScoutUiFile(
  parsed: Record<string, unknown>,
): ScoutUiFile | null {
  if (
    parsed.lenses == null &&
    parsed.universeSet == null &&
    parsed.memory == null
  ) {
    return null;
  }
  return {
    lenses: asLenses(parsed.lenses),
    universeSet:
      typeof parsed.universeSet === "string" && parsed.universeSet
        ? parsed.universeSet
        : "all",
    memory: asMemory(parsed.memory),
  };
}

const scoutUiBag = defineBag<ScoutUiFile>({
  key: SCOUT_UI_KEY,
  empty: emptyScoutUi,
  read: readScoutUiFile,
  write: (file) => ({
    lenses: file.lenses,
    universeSet: file.universeSet,
    memory: file.memory,
  }),
});

/** Demo has no overnight tape publish — first paint must not ask Watch?. */
function demoSeedUi(): ScoutUiFile {
  return {
    lenses: [...DEFAULT_SCOUT_LENSES],
    universeSet: "all",
    memory: null,
  };
}

let demoScoutUi: ScoutUiFile = demoSeedUi();
const demoListeners = new Set<() => void>();

function notifyDemo(): void {
  for (const fn of demoListeners) fn();
}

export function useScoutUiBag(isDemo: boolean): {
  file: ScoutUiFile;
  setFile: (next: ScoutUiFile) => void;
} {
  const [file, setFileState] = useState<ScoutUiFile>(() =>
    isDemo ? demoScoutUi : scoutUiBag.load(),
  );

  useEffect(() => {
    if (isDemo) {
      setFileState(demoScoutUi);
      const onChange = () => setFileState(demoScoutUi);
      demoListeners.add(onChange);
      return () => {
        demoListeners.delete(onChange);
      };
    }
    setFileState(scoutUiBag.load());
    return onBagsChange([SCOUT_UI_KEY], () => setFileState(scoutUiBag.load()));
  }, [isDemo]);

  const setFile = useCallback(
    (next: ScoutUiFile) => {
      if (isDemo) {
        demoScoutUi = next;
        setFileState(next);
        notifyDemo();
        return;
      }
      setFileState(next);
      scoutUiBag.save(next);
    },
    [isDemo],
  );

  return { file, setFile };
}
