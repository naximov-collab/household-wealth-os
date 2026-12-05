import { describe, expect, it } from "vitest";
import {
  HA_SEEDED_ENERGY_MONTHS,
  addCalendarMonth,
  computeSolarRoi,
  energyMonthNet,
  firstCountedPostInstallMonth,
  resolveBaseline,
} from "../src/solarRoi";

const cpi = [
  { date: "2025-01", index: 100 },
  { date: "2025-07", index: 101 },
  { date: "2026-01", index: 102 },
  { date: "2026-07", index: 103 },
  { date: "2026-08", index: 103.5 },
];

describe("energyMonthNet", () => {
  it("is import + gas − export", () => {
    expect(
      energyMonthNet({ importGbp: 13.33, gasGbp: 27.03, exportGbp: 46.76 }),
    ).toBeCloseTo(-6.4, 2);
  });

  it("uses actual net when the breakdown is incomplete", () => {
    expect(energyMonthNet({ actualNetGbp: 42.5 })).toBeCloseTo(42.5, 2);
    expect(
      energyMonthNet({ importGbp: 10, actualNetGbp: 42.5 }),
    ).toBeCloseTo(42.5, 2);
  });

  it("prefers a complete breakdown over a stored actual net", () => {
    expect(
      energyMonthNet({
        importGbp: 10,
        gasGbp: 5,
        exportGbp: 1,
        actualNetGbp: 99,
      }),
    ).toBeCloseTo(14, 2);
  });
});

describe("firstCountedPostInstallMonth", () => {
  it("skips partial install month by default", () => {
    expect(firstCountedPostInstallMonth("2026-04-01")).toBe("2026-05");
  });
  it("can include install month", () => {
    expect(firstCountedPostInstallMonth("2026-04-01", false)).toBe("2026-04");
  });
});

describe("addCalendarMonth", () => {
  it("rolls years", () => {
    expect(addCalendarMonth("2025-12", 1)).toBe("2026-01");
    expect(addCalendarMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("resolveBaseline", () => {
  it("prefers same calendar month", () => {
    const pre = new Map([
      ["2025-07", 100],
      ["2025-08", 110],
    ]);
    const r = resolveBaseline("2026-07", pre);
    expect(r.source).toBe("same_month");
    expect(r.value).toBe(100);
  });

  it("falls back to season average", () => {
    const pre = new Map([
      ["2025-06", 90],
      ["2025-08", 110],
    ]);
    const r = resolveBaseline("2026-07", pre);
    expect(r.source).toBe("season_average");
    expect(r.value).toBe(100);
  });
});

describe("computeSolarRoi", () => {
  it("computes July 2026 saving vs July 2025 baseline", () => {
    const summary = computeSolarRoi(
      HA_SEEDED_ENERGY_MONTHS,
      {
        capexGbp: 12_500,
        installDate: "2026-04-01",
        skipPartialInstallMonth: true,
      },
      cpi,
    );

    const jul = summary.months.find((m) => m.month === "2026-07");
    expect(jul?.phase).toBe("post_install");
    expect(jul?.baselineSource).toBe("same_month");
    // July 2025 net = 78.76+21.24 = 100
    expect(jul?.baselineRaw).toBeCloseTo(100, 1);
    // actual ≈ -6.4
    expect(jul?.actualNet).toBeCloseTo(-6.4, 1);
    // inflated from Jul 2025 (101) to Jul 2026 (103): 100 * 103/101
    expect(jul?.baselineInflated).toBeCloseTo((100 * 103) / 101, 1);
    expect(jul?.saving).toBeGreaterThan(90);

    // April not counted when skip partial
    const apr = summary.months.find((m) => m.month === "2026-04");
    expect(apr?.cumulativeSaving).toBeNull();
    expect(summary.firstCountedMonth).toBe("2026-05");
    expect(summary.monthsLive).toBeGreaterThanOrEqual(3);
    expect(summary.cumulativeSaving).toBeGreaterThan(0);
    expect(summary.pctRecovered).not.toBeNull();
    expect(summary.remainingGbp).toBeLessThan(12_500);
  });

  it("accepts a post-install month with only actual net", () => {
    const summary = computeSolarRoi(
      [
        { month: "2025-07", importGbp: 78.76, gasGbp: 21.24, exportGbp: 0 },
        { month: "2026-07", actualNetGbp: -6.4 },
      ],
      {
        capexGbp: 12_500,
        installDate: "2026-04-01",
        skipPartialInstallMonth: true,
      },
      cpi,
    );
    const jul = summary.months.find((m) => m.month === "2026-07");
    expect(jul?.actualNet).toBeCloseTo(-6.4, 1);
    expect(jul?.importGbp).toBeNull();
    expect(jul?.gasGbp).toBeNull();
    expect(jul?.exportGbp).toBeNull();
    expect(jul?.baselineSource).toBe("same_month");
    expect(jul?.saving).not.toBeNull();
  });

  it("handles empty rows", () => {
    const s = computeSolarRoi(
      [],
      { capexGbp: 12_500, installDate: "2026-04-01" },
      cpi,
    );
    expect(s.monthsLive).toBe(0);
    expect(s.cumulativeSaving).toBe(0);
    expect(s.remainingGbp).toBe(12_500);
  });
});
