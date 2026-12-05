/**
 * Home energy install ROI — pure compute.
 *
 * Capex payback via seasonal pre-install baseline vs post-install actuals.
 * Primary series: whole Octopus net = import + gas − export,
 * or an entered actual net when the breakdown is incomplete.
 * Baseline months are CPI-inflated into the comparison month.
 */

import { inflateMoney, toYearMonth, type CpiIndexPoint } from "./inflation";
import { round2 } from "./money";

export type EnergyMonthRow = {
  /** YYYY-MM */
  month: string;
  /** Optional Octopus breakdown. Omit when only actual net is known. */
  importGbp?: number;
  gasGbp?: number;
  exportGbp?: number;
  /**
   * Month net used for ROI when the breakdown is incomplete.
   * When all three of import/gas/export are present and this is omitted,
   * net is import + gas − export.
   */
  actualNetGbp?: number;
  /** Row clock for multi-device merge. Ignored by ROI math. */
  updatedAt?: string;
};

export type SolarRoiConfig = {
  capexGbp: number;
  /** ISO date or YYYY-MM-DD — first day of generation/export era */
  installDate: string;
  /**
   * If true (default), cumulative metrics start at the first full calendar
   * month after install (e.g. install 2026-04-01 → from 2026-05).
   * If false, include the install month.
   */
  skipPartialInstallMonth?: boolean;
};

export type MonthBaselineSource =
  | "same_month"
  | "season_average"
  | "all_preinstall_average"
  | "none";

export type SolarRoiMonthResult = {
  month: string;
  phase: "pre_install" | "post_install";
  actualNet: number;
  importGbp: number | null;
  gasGbp: number | null;
  exportGbp: number | null;
  /** Present only for post-install months with a baseline */
  baselineRaw: number | null;
  baselineInflated: number | null;
  baselineSource: MonthBaselineSource;
  /** baselineInflated − actualNet; null if no baseline */
  saving: number | null;
  /** Running total of savings from first counted post-install month */
  cumulativeSaving: number | null;
};

export type SolarRoiSummary = {
  capexGbp: number;
  installDate: string;
  installYearMonth: string;
  firstCountedMonth: string | null;
  monthsLive: number;
  cumulativeSaving: number;
  pctRecovered: number | null;
  remainingGbp: number;
  avgMonthlySaving: number | null;
  /** Rough months to full payback from now if avg > 0 */
  estMonthsRemaining: number | null;
  estPaybackDate: string | null;
  /** Annualised from average monthly (monthsLive ≥ 1) */
  annualisedSaving: number | null;
  /** Simple ROI = annualised / capex */
  simpleAnnualRoi: number | null;
  trailing12mSaving: number | null;
  months: SolarRoiMonthResult[];
};

const SEASON_OF: Record<number, number> = {
  1: 0,
  2: 0,
  3: 1,
  4: 1,
  5: 1,
  6: 2,
  7: 2,
  8: 2,
  9: 3,
  10: 3,
  11: 3,
  12: 0,
};

function finiteMoney(v: number | undefined): number | null {
  if (v == null || !Number.isFinite(Number(v))) return null;
  return Number(v);
}

export function hasCompleteEnergyBreakdown(
  row: Pick<EnergyMonthRow, "importGbp" | "gasGbp" | "exportGbp">,
): boolean {
  return (
    finiteMoney(row.importGbp) != null &&
    finiteMoney(row.gasGbp) != null &&
    finiteMoney(row.exportGbp) != null
  );
}

export function energyMonthNet(
  row: Pick<EnergyMonthRow, "importGbp" | "gasGbp" | "exportGbp" | "actualNetGbp">,
): number {
  if (hasCompleteEnergyBreakdown(row)) {
    return round2(
      Number(row.importGbp) + Number(row.gasGbp) - Number(row.exportGbp),
    );
  }
  const enteredNet = finiteMoney(row.actualNetGbp);
  if (enteredNet != null) return round2(enteredNet);
  return 0;
}

export function installYearMonth(installDate: string): string {
  return toYearMonth(installDate);
}

/** First calendar month that counts toward ROI (usually month after install). */
export function firstCountedPostInstallMonth(
  installDate: string,
  skipPartial: boolean = true,
): string {
  const ym = installYearMonth(installDate);
  if (!skipPartial) return ym;
  return addCalendarMonth(ym, 1);
}

export function addCalendarMonth(ym: string, delta: number): string {
  const [ys, ms] = toYearMonth(ym).split("-");
  let y = Number(ys);
  let m = Number(ms) - 1 + delta;
  while (m < 0) {
    m += 12;
    y -= 1;
  }
  while (m > 11) {
    m -= 12;
    y += 1;
  }
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

function monthNumber(ym: string): number {
  return Number(toYearMonth(ym).slice(5, 7));
}

function seasonOf(ym: string): number {
  return SEASON_OF[monthNumber(ym)] ?? 0;
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return round2(nums.reduce((a, b) => a + b, 0) / nums.length);
}

/**
 * Pick baseline £ for a post-install month from pre-install actual nets.
 */
export function resolveBaseline(
  postMonth: string,
  preInstallNets: Map<string, number>,
): { value: number | null; source: MonthBaselineSource } {
  // Same calendar month from a prior year (e.g. 2025-07 for 2026-07).
  const mm = toYearMonth(postMonth).slice(5, 7);
  const sameMonthVals: number[] = [];
  for (const [k, v] of preInstallNets) {
    if (k.slice(5, 7) === mm) sameMonthVals.push(v);
  }
  if (sameMonthVals.length) {
    return { value: avg(sameMonthVals), source: "same_month" };
  }

  const season = seasonOf(postMonth);
  const seasonVals: number[] = [];
  for (const [k, v] of preInstallNets) {
    if (seasonOf(k) === season) seasonVals.push(v);
  }
  if (seasonVals.length) {
    return { value: avg(seasonVals), source: "season_average" };
  }

  const all = [...preInstallNets.values()];
  if (all.length) {
    return { value: avg(all), source: "all_preinstall_average" };
  }
  return { value: null, source: "none" };
}

export function computeSolarRoi(
  rows: EnergyMonthRow[],
  config: SolarRoiConfig,
  cpiSeries: CpiIndexPoint[],
): SolarRoiSummary {
  const capexGbp = Math.max(0, Number(config.capexGbp) || 0);
  const installDate = config.installDate?.trim() || "2026-04-01";
  const skipPartial = config.skipPartialInstallMonth !== false;
  const installYm = installYearMonth(installDate);
  const firstCounted = firstCountedPostInstallMonth(installDate, skipPartial);

  const sorted = rows
    .map((r) => ({
      month: toYearMonth(r.month),
      importGbp: finiteMoney(r.importGbp) ?? undefined,
      gasGbp: finiteMoney(r.gasGbp) ?? undefined,
      exportGbp: finiteMoney(r.exportGbp) ?? undefined,
      actualNetGbp: finiteMoney(r.actualNetGbp) ?? undefined,
    }))
    .filter((r) => /^\d{4}-\d{2}$/.test(r.month))
    .sort((a, b) => a.month.localeCompare(b.month));

  // Dedupe by month (last wins)
  const byMonth = new Map<string, (typeof sorted)[0]>();
  for (const r of sorted) byMonth.set(r.month, r);

  const preInstallNets = new Map<string, number>();
  for (const [m, r] of byMonth) {
    if (m < installYm) {
      preInstallNets.set(m, energyMonthNet(r));
    }
  }

  const months: SolarRoiMonthResult[] = [];
  let cumulative = 0;
  let monthsLive = 0;
  let firstCountedSeen: string | null = null;
  const postSavings: { month: string; saving: number }[] = [];

  for (const [m, r] of [...byMonth.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const actualNet = energyMonthNet(r);
    const isPost = m >= installYm;

    if (!isPost) {
      months.push({
        month: m,
        phase: "pre_install",
        actualNet,
        importGbp: r.importGbp != null ? round2(r.importGbp) : null,
        gasGbp: r.gasGbp != null ? round2(r.gasGbp) : null,
        exportGbp: r.exportGbp != null ? round2(r.exportGbp) : null,
        baselineRaw: null,
        baselineInflated: null,
        baselineSource: "none",
        saving: null,
        cumulativeSaving: null,
      });
      continue;
    }

    const counts = m >= firstCounted;
    const { value: baselineRaw, source } = resolveBaseline(m, preInstallNets);

    let baselineInflated: number | null = null;
    let saving: number | null = null;
    let cumOut: number | null = null;

    if (baselineRaw != null) {
      // Inflate from a representative pre-install ref month (prefer same MM)
      const mm = m.slice(5, 7);
      let refMonth = [...preInstallNets.keys()].find((k) => k.slice(5, 7) === mm);
      if (!refMonth) {
        const season = seasonOf(m);
        refMonth = [...preInstallNets.keys()].find((k) => seasonOf(k) === season);
      }
      if (!refMonth) {
        refMonth = [...preInstallNets.keys()].sort().at(-1);
      }
      const inflated =
        refMonth != null
          ? inflateMoney(baselineRaw, `${refMonth}-01`, `${m}-01`, cpiSeries)
          : baselineRaw;
      baselineInflated = inflated ?? baselineRaw;
      saving = round2(baselineInflated - actualNet);

      if (counts) {
        cumulative = round2(cumulative + saving);
        monthsLive += 1;
        if (!firstCountedSeen) firstCountedSeen = m;
        postSavings.push({ month: m, saving });
        cumOut = cumulative;
      }
    }

    months.push({
      month: m,
      phase: "post_install",
      actualNet,
      importGbp: r.importGbp != null ? round2(r.importGbp) : null,
      gasGbp: r.gasGbp != null ? round2(r.gasGbp) : null,
      exportGbp: r.exportGbp != null ? round2(r.exportGbp) : null,
      baselineRaw: baselineRaw != null ? round2(baselineRaw) : null,
      baselineInflated:
        baselineInflated != null ? round2(baselineInflated) : null,
      baselineSource: source,
      saving,
      cumulativeSaving: cumOut,
    });
  }

  const avgMonthly =
    monthsLive > 0 ? round2(cumulative / monthsLive) : null;
  const annualised =
    avgMonthly != null ? round2(avgMonthly * 12) : null;
  const simpleAnnualRoi =
    annualised != null && capexGbp > 0
      ? annualised / capexGbp
      : null;
  const remaining = round2(Math.max(capexGbp - cumulative, 0));
  const estMonthsRemaining =
    avgMonthly != null && avgMonthly > 0
      ? Math.ceil(remaining / avgMonthly)
      : null;

  let estPaybackDate: string | null = null;
  if (estMonthsRemaining != null && firstCountedSeen) {
    // From last counted month + remaining
    const last = postSavings.at(-1)?.month ?? firstCountedSeen;
    estPaybackDate = addCalendarMonth(last, estMonthsRemaining);
  }

  const trailing = postSavings.slice(-12);
  const trailing12mSaving =
    trailing.length > 0
      ? round2(trailing.reduce((s, x) => s + x.saving, 0))
      : null;

  return {
    capexGbp,
    installDate,
    installYearMonth: installYm,
    firstCountedMonth: firstCountedSeen,
    monthsLive,
    cumulativeSaving: cumulative,
    pctRecovered: capexGbp > 0 ? cumulative / capexGbp : null,
    remainingGbp: remaining,
    avgMonthlySaving: avgMonthly,
    estMonthsRemaining,
    estPaybackDate,
    annualisedSaving: annualised,
    simpleAnnualRoi,
    trailing12mSaving,
    months,
  };
}

/** Default capex / install for this household install. */
export const DEFAULT_SOLAR_ROI_CONFIG: SolarRoiConfig = {
  capexGbp: 12_500,
  installDate: "2026-04-01",
  skipPartialInstallMonth: true,
};

/**
 * Seed rows from HA Octopus monthly LTS (import/gas/export change).
 * Export = 0 where not yet in LTS. Net derived as import+gas−export.
 */
export const HA_SEEDED_ENERGY_MONTHS: EnergyMonthRow[] = [
  { month: "2025-07", importGbp: 78.76, gasGbp: 21.24, exportGbp: 0 },
  { month: "2025-08", importGbp: 83.0, gasGbp: 29.89, exportGbp: 0 },
  { month: "2025-09", importGbp: 76.77, gasGbp: 55.72, exportGbp: 0 },
  { month: "2025-10", importGbp: 105.63, gasGbp: 74.08, exportGbp: 0 },
  { month: "2025-11", importGbp: 131.44, gasGbp: 99.06, exportGbp: 0 },
  { month: "2025-12", importGbp: 88.97, gasGbp: 146.4, exportGbp: 0 },
  { month: "2026-01", importGbp: 262.22, gasGbp: 141.88, exportGbp: 0 },
  { month: "2026-02", importGbp: 134.97, gasGbp: 88.72, exportGbp: 0 },
  { month: "2026-03", importGbp: 160.7, gasGbp: 92.51, exportGbp: 0 },
  { month: "2026-04", importGbp: 77.16, gasGbp: 63.84, exportGbp: 0 },
  { month: "2026-05", importGbp: 18.88, gasGbp: 16.79, exportGbp: 0 },
  { month: "2026-06", importGbp: 18.57, gasGbp: 44.32, exportGbp: 11.25 },
  { month: "2026-07", importGbp: 13.33, gasGbp: 27.03, exportGbp: 46.76 },
  { month: "2026-08", importGbp: 4.92, gasGbp: 9.68, exportGbp: 13.47 },
];
