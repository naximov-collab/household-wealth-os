import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { energyMonthNet, HA_SEEDED_ENERGY_MONTHS } from "@investment-tracker/core";
import {
  draftFromEnergyRow,
  emptyMonthDraft,
  energyMonthFromDraft,
} from "./energyMonthDraft";
import {
  defaultSolarRoiStore,
  loadSolarRoiStore,
  persistRemoveEnergyMonth,
  persistSolarRoiConfig,
  persistUpsertEnergyMonth,
  saveSolarRoiStore,
  SOLAR_ROI_BAG_KEY,
} from "./solarRoiStore";

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const emptyDraft = {
  month: "2026-08",
  actualNetGbp: "",
  importGbp: "",
  gasGbp: "",
  exportGbp: "",
};

describe("energy month draft", () => {
  afterEach(() => vi.useRealTimers());

  it("defaults a new month to the local calendar month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 12, 23, 30));
    expect(emptyMonthDraft().month).toBe("2026-09");
  });

  it("returns null when the net or month is missing", () => {
    expect(energyMonthFromDraft(emptyDraft)).toBeNull();
    expect(
      energyMonthFromDraft({ ...emptyDraft, month: "August", actualNetGbp: "12" }),
    ).toBeNull();
  });

  it("drops leftover breakdown when only the net changed", () => {
    const prior = {
      month: "2026-08",
      importGbp: 4,
      gasGbp: 9,
      exportGbp: 3,
    };
    const draft = {
      ...draftFromEnergyRow(prior),
      actualNetGbp: "20",
    };
    expect(energyMonthFromDraft(draft, prior)).toEqual({
      month: "2026-08",
      actualNetGbp: 20,
    });
  });

  it("keeps a matching breakdown with the typed net", () => {
    expect(
      energyMonthFromDraft({
        month: "2026-08",
        actualNetGbp: "10",
        importGbp: "8",
        gasGbp: "5",
        exportGbp: "3",
      }),
    ).toEqual({
      month: "2026-08",
      actualNetGbp: 10,
      importGbp: 8,
      gasGbp: 5,
      exportGbp: 3,
    });
  });
});

describe("solar ROI bag", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the seed when the bag is missing or corrupt", () => {
    expect(loadSolarRoiStore().months).toHaveLength(HA_SEEDED_ENERGY_MONTHS.length);
    localStorage.setItem(SOLAR_ROI_BAG_KEY, "{not json");
    expect(loadSolarRoiStore().months[0]?.month).toBe(
      HA_SEEDED_ENERGY_MONTHS[0]?.month,
    );
  });

  it("keeps a typed month net after save and reload", () => {
    saveSolarRoiStore(defaultSolarRoiStore());
    const prior = loadSolarRoiStore().months.find((m) => m.month === "2026-08");
    const row = energyMonthFromDraft(
      { ...draftFromEnergyRow(prior!), actualNetGbp: "20" },
      prior,
    );
    expect(row).toEqual({ month: "2026-08", actualNetGbp: 20 });
    persistUpsertEnergyMonth(loadSolarRoiStore(), row!);
    const aug = loadSolarRoiStore().months.find((m) => m.month === "2026-08");
    expect(aug?.actualNetGbp).toBe(20);
    expect(aug?.importGbp).toBeUndefined();
    expect(energyMonthNet(aug!)).toBe(20);
    expect(typeof aug?.updatedAt).toBe("string");
  });

  it("keeps install settings after save and reload", () => {
    saveSolarRoiStore(defaultSolarRoiStore());
    persistSolarRoiConfig(loadSolarRoiStore(), { capexGbp: 12_345 });
    expect(loadSolarRoiStore().config.capexGbp).toBe(12_345);
  });

  it("tombstones a removed month", () => {
    saveSolarRoiStore(defaultSolarRoiStore());
    persistRemoveEnergyMonth(loadSolarRoiStore(), "2026-08");
    expect(loadSolarRoiStore().months.some((m) => m.month === "2026-08")).toBe(
      false,
    );
    const raw = JSON.parse(localStorage.getItem(SOLAR_ROI_BAG_KEY)!) as {
      deletedIds: Record<string, string>;
    };
    expect(raw.deletedIds["2026-08"]).toMatch(/T/);
  });
});
