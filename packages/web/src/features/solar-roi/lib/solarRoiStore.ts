import {
  DEFAULT_SOLAR_ROI_CONFIG,
  HA_SEEDED_ENERGY_MONTHS,
  type EnergyMonthRow,
  type SolarRoiConfig,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

export const SOLAR_ROI_BAG_KEY = "wealth-os-solar-roi-v1";

export type SolarRoiStore = {
  version: 1;
  updatedAt: string;
  config: SolarRoiConfig;
  months: EnergyMonthRow[];
  /** True once user has saved or accepted seed (avoid re-seeding over edits) */
  seededFromHa?: boolean;
};

export function defaultSolarRoiStore(): SolarRoiStore {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    config: { ...DEFAULT_SOLAR_ROI_CONFIG },
    months: HA_SEEDED_ENERGY_MONTHS.map((r) => ({ ...r })),
    seededFromHa: true,
  };
}

function optMoney(v: unknown): number | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function rowUpdatedAt(r: Partial<EnergyMonthRow> & { updatedAt?: unknown }): string | undefined {
  return typeof r.updatedAt === "string" && r.updatedAt ? r.updatedAt : undefined;
}

function normaliseRow(
  r: Partial<EnergyMonthRow> & { updatedAt?: unknown },
): EnergyMonthRow | null {
  const month = String(r.month ?? "").trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const importGbp = optMoney(r.importGbp);
  const gasGbp = optMoney(r.gasGbp);
  const exportGbp = optMoney(r.exportGbp);
  const actualNetGbp = optMoney(r.actualNetGbp);
  if (
    actualNetGbp == null &&
    importGbp == null &&
    gasGbp == null &&
    exportGbp == null
  ) {
    return null;
  }
  const updatedAt = rowUpdatedAt(r);
  return {
    month,
    ...(importGbp != null ? { importGbp } : {}),
    ...(gasGbp != null ? { gasGbp } : {}),
    ...(exportGbp != null ? { exportGbp } : {}),
    ...(actualNetGbp != null ? { actualNetGbp } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function stampMonth(row: EnergyMonthRow): EnergyMonthRow {
  return { ...row, updatedAt: new Date().toISOString() };
}

export function upsertEnergyMonth(
  store: SolarRoiStore,
  row: EnergyMonthRow,
): SolarRoiStore {
  const stamped = stampMonth(row);
  const rest = store.months.filter((m) => m.month !== stamped.month);
  return {
    ...store,
    seededFromHa: true,
    months: [...rest, stamped].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

function removeEnergyMonth(
  store: SolarRoiStore,
  month: string,
): SolarRoiStore {
  return {
    ...store,
    months: store.months.filter((m) => m.month !== month),
  };
}

const solarRoiBag = defineBag<SolarRoiStore>({
  key: SOLAR_ROI_BAG_KEY,
  empty: defaultSolarRoiStore,
  tombstones: true,
  read: (p) => {
    const parsed = p as Partial<SolarRoiStore>;
    if (!Array.isArray(parsed.months) || !parsed.config) return null;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      config: {
        capexGbp:
          Number(parsed.config.capexGbp) || DEFAULT_SOLAR_ROI_CONFIG.capexGbp,
        installDate:
          parsed.config.installDate?.trim() ||
          DEFAULT_SOLAR_ROI_CONFIG.installDate,
        skipPartialInstallMonth:
          parsed.config.skipPartialInstallMonth !== false,
      },
      months: parsed.months
        .map(normaliseRow)
        .filter((r): r is EnergyMonthRow => r !== null),
      seededFromHa: parsed.seededFromHa === true,
    };
  },
});

export const loadSolarRoiStore = solarRoiBag.load;
export const saveSolarRoiStore = solarRoiBag.save;
export const onSolarRoiStoreChange = solarRoiBag.onChange;

export function persistUpsertEnergyMonth(
  store: SolarRoiStore,
  row: EnergyMonthRow,
): SolarRoiStore {
  const next = upsertEnergyMonth(store, row);
  saveSolarRoiStore(next, { restoredIds: [row.month] });
  return next;
}

export function persistRemoveEnergyMonth(
  store: SolarRoiStore,
  month: string,
): SolarRoiStore {
  const next = removeEnergyMonth(store, month);
  saveSolarRoiStore(next, { removedIds: [month] });
  return next;
}

export function persistSolarRoiConfig(
  store: SolarRoiStore,
  patch: Partial<SolarRoiConfig>,
): SolarRoiStore {
  const next: SolarRoiStore = {
    ...store,
    seededFromHa: true,
    config: { ...store.config, ...patch },
  };
  saveSolarRoiStore(next);
  return next;
}
