/**
 * Attach household-chart disagreement and moving-average tips.
 * Never replace a published overnight tape (or fill a missing one) from
 * household bars — those are a different series.
 * Demo keeps curated snapshot fields so shortlists stay deterministic.
 */

import { useEffect, useMemo, useState } from "react";
import {
  buildTapeSplit,
  scoutFieldsFromBars,
  type ScoutSnapshot,
  type ScoutTapeFields,
} from "@investment-tracker/engine";
import { loadTapeBatch } from "@/features/markets/lib/tapeStore";

/** Cap Worker / history fan-out on Scout open. */
export const SCOUT_TAPE_ENRICH_CAP = 40;

export function enrichScoutWithTape(
  universe: ScoutSnapshot[],
  tapeBySymbol: Record<string, ScoutTapeFields>,
): ScoutSnapshot[] {
  if (Object.keys(tapeBySymbol).length === 0) return universe;
  return universe.map((s) => {
    const fields = tapeBySymbol[s.symbol.toUpperCase()];
    if (!fields) return s;
    const split = buildTapeSplit(s, {
      rsi: fields.rsi,
      lastDay: fields.lastDay,
    });
    const next: ScoutSnapshot = {
      ...s,
      aboveMa50:
        fields.above50 !== undefined ? fields.above50 : s.aboveMa50,
      aboveMa200:
        fields.above200 !== undefined ? fields.above200 : s.aboveMa200,
    };
    return split ? { ...next, tapeSplit: split } : next;
  });
}

export function useScoutTapeEnrich(
  universe: ScoutSnapshot[],
  prioritySymbols: string[],
  isDemo: boolean,
): { universe: ScoutSnapshot[]; loading: boolean } {
  const [tapeFields, setTapeFields] = useState<
    Record<string, ScoutTapeFields>
  >({});
  const [loading, setLoading] = useState(false);

  const key = useMemo(() => {
    const uniq = [
      ...new Set(
        prioritySymbols.map((s) => s.trim().toUpperCase()).filter(Boolean),
      ),
    ]
      .sort()
      .slice(0, SCOUT_TAPE_ENRICH_CAP);
    return uniq.join(",");
  }, [prioritySymbols]);

  useEffect(() => {
    if (isDemo || !key) {
      setLoading(false);
      return;
    }
    const symbols = key.split(",");
    let cancelled = false;
    setLoading(true);
    void loadTapeBatch(symbols, { demo: false })
      .then((batch) => {
        if (cancelled) return;
        const next: Record<string, ScoutTapeFields> = {};
        for (const [sym, series] of Object.entries(batch)) {
          const fields = scoutFieldsFromBars(series.bars);
          if (fields) next[sym.toUpperCase()] = fields;
        }
        setTapeFields((prev) => ({ ...prev, ...next }));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo, key]);

  const enriched = useMemo(
    () => (isDemo ? universe : enrichScoutWithTape(universe, tapeFields)),
    [isDemo, universe, tapeFields],
  );

  return { universe: enriched, loading };
}
