import type { BankCsvImportPhase } from "./bankCsvImport";

export const IMPORT_HOLD_DONE_MS = 1800;
const IMPORT_HOLD_ERROR_MS = 4200;

type ImportWork = {
  phase: BankCsvImportPhase;
  rowsDone: number;
  rowsTotal: number;
  mergeDone: number;
  mergeTotal: number;
};

/** Map work to a 0–100 target. Reading is a small head start so the ring moves immediately. */
export function importTargetPercent(w: ImportWork): number {
  if (w.phase === "idle") return 0;
  if (w.phase === "error") return 0;
  if (w.phase === "done") return 100;
  if (w.phase === "reading") return 6;
  if (w.phase === "parsing") {
    const total = Math.max(1, w.rowsTotal);
    const frac = Math.min(1, Math.max(0, w.rowsDone / total));
    return 8 + frac * 60;
  }
  const total = Math.max(1, w.mergeTotal);
  const frac = Math.min(1, Math.max(0, w.mergeDone / total));
  return 68 + frac * 30;
}

/** Ease the visible percent toward the target so the ring never jumps. */
export function easeDisplayPercent(display: number, target: number): number {
  const t = Math.min(100, Math.max(0, target));
  const d = Math.min(100, Math.max(0, display));
  if (Math.abs(t - d) < 0.35) return t;
  return d + (t - d) * 0.22;
}

export function stepImportChip(args: {
  phase: BankCsvImportPhase;
  now: number;
  holdUntil: number;
  dismissed: boolean;
}): { visible: boolean; holdUntil: number } {
  if (args.dismissed || args.phase === "idle") {
    return { visible: false, holdUntil: 0 };
  }
  if (args.phase === "reading" || args.phase === "parsing" || args.phase === "saving") {
    return { visible: true, holdUntil: 0 };
  }
  const hold =
    args.holdUntil > 0
      ? args.holdUntil
      : args.now +
        (args.phase === "error" ? IMPORT_HOLD_ERROR_MS : IMPORT_HOLD_DONE_MS);
  return { visible: args.now < hold, holdUntil: hold };
}

export function importChipLabel(
  phase: BankCsvImportPhase,
  displayPercent: number,
): string {
  if (phase === "done") return "Done";
  if (phase === "error") return "Failed";
  return `${Math.round(displayPercent)}%`;
}
