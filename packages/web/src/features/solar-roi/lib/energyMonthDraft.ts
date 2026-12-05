import {
  currentMonth,
  energyMonthNet,
  hasCompleteEnergyBreakdown,
  round2,
  type EnergyMonthRow,
} from "@investment-tracker/core";

export type MonthDraft = {
  month: string;
  actualNetGbp: string;
  importGbp: string;
  gasGbp: string;
  exportGbp: string;
};

export function emptyMonthDraft(): MonthDraft {
  return {
    month: currentMonth(),
    actualNetGbp: "",
    importGbp: "",
    gasGbp: "",
    exportGbp: "",
  };
}

export function draftFromEnergyRow(row: EnergyMonthRow): MonthDraft {
  return {
    month: row.month,
    actualNetGbp: String(energyMonthNet(row)),
    importGbp: row.importGbp != null ? String(row.importGbp) : "",
    gasGbp: row.gasGbp != null ? String(row.gasGbp) : "",
    exportGbp: row.exportGbp != null ? String(row.exportGbp) : "",
  };
}

function parseOptionalGbp(raw: string): number | undefined {
  const t = raw.trim();
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function parseRequiredGbp(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function sameMoney(a: number | undefined, b: number | undefined): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return Math.abs(a - b) < 0.005;
}

/**
 * Build the row that Save writes. A typed net that disagrees with leftover
 * import/gas/export (the usual mobile edit) drops those leftovers so the
 * graph uses the net the household typed.
 */
export function energyMonthFromDraft(
  draft: MonthDraft,
  prior?: EnergyMonthRow,
): EnergyMonthRow | null {
  const month = draft.month.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const actualNetGbp = parseRequiredGbp(draft.actualNetGbp);
  if (actualNetGbp == null) return null;
  const importGbp = parseOptionalGbp(draft.importGbp);
  const gasGbp = parseOptionalGbp(draft.gasGbp);
  const exportGbp = parseOptionalGbp(draft.exportGbp);
  const complete = hasCompleteEnergyBreakdown({
    importGbp,
    gasGbp,
    exportGbp,
  });
  const computed = complete
    ? round2(Number(importGbp) + Number(gasGbp) - Number(exportGbp))
    : null;
  const netDisagrees =
    computed != null && Math.abs(computed - actualNetGbp) >= 0.005;
  const breakdownChanged =
    prior != null &&
    (!sameMoney(importGbp, prior.importGbp) ||
      !sameMoney(gasGbp, prior.gasGbp) ||
      !sameMoney(exportGbp, prior.exportGbp));
  const netChanged =
    prior == null || Math.abs(energyMonthNet(prior) - actualNetGbp) >= 0.005;

  if (netDisagrees && netChanged && !breakdownChanged) {
    return { month, actualNetGbp };
  }
  if (netDisagrees && breakdownChanged) {
    return {
      month,
      ...(importGbp != null ? { importGbp } : {}),
      ...(gasGbp != null ? { gasGbp } : {}),
      ...(exportGbp != null ? { exportGbp } : {}),
    };
  }

  const row: EnergyMonthRow = { month, actualNetGbp };
  if (importGbp != null) row.importGbp = importGbp;
  if (gasGbp != null) row.gasGbp = gasGbp;
  if (exportGbp != null) row.exportGbp = exportGbp;
  return row;
}
