import { describe, expect, it } from "vitest";
import {
  easeDisplayPercent,
  importChipLabel,
  importTargetPercent,
  IMPORT_HOLD_DONE_MS,
  stepImportChip,
} from "./bankCsvProgress";

describe("importTargetPercent", () => {
  it("moves through reading, parse, merge, done", () => {
    expect(importTargetPercent({
      phase: "reading",
      rowsDone: 0,
      rowsTotal: 0,
      mergeDone: 0,
      mergeTotal: 0,
    })).toBe(6);
    expect(
      importTargetPercent({
        phase: "parsing",
        rowsDone: 50,
        rowsTotal: 100,
        mergeDone: 0,
        mergeTotal: 0,
      }),
    ).toBe(38);
    expect(
      importTargetPercent({
        phase: "saving",
        rowsDone: 100,
        rowsTotal: 100,
        mergeDone: 0,
        mergeTotal: 200,
      }),
    ).toBe(68);
    expect(
      importTargetPercent({
        phase: "saving",
        rowsDone: 100,
        rowsTotal: 100,
        mergeDone: 200,
        mergeTotal: 200,
      }),
    ).toBe(98);
    expect(
      importTargetPercent({
        phase: "done",
        rowsDone: 100,
        rowsTotal: 100,
        mergeDone: 200,
        mergeTotal: 200,
      }),
    ).toBe(100);
  });
});

describe("easeDisplayPercent", () => {
  it("approaches the target without overshooting", () => {
    let d = 0;
    for (let i = 0; i < 40; i++) d = easeDisplayPercent(d, 42);
    expect(d).toBeCloseTo(42, 0);
    expect(easeDisplayPercent(41.8, 42)).toBe(42);
  });
});

describe("stepImportChip", () => {
  it("shows immediately while running and holds Done", () => {
    expect(
      stepImportChip({
        phase: "parsing",
        now: 1000,
        holdUntil: 0,
        dismissed: false,
      }).visible,
    ).toBe(true);
    const started = stepImportChip({
      phase: "done",
      now: 1000,
      holdUntil: 0,
      dismissed: false,
    });
    expect(started.visible).toBe(true);
    expect(started.holdUntil).toBe(1000 + IMPORT_HOLD_DONE_MS);
    expect(
      stepImportChip({
        phase: "done",
        now: started.holdUntil,
        holdUntil: started.holdUntil,
        dismissed: false,
      }).visible,
    ).toBe(false);
  });
});

describe("importChipLabel", () => {
  it("uses a percent while running", () => {
    expect(importChipLabel("saving", 73.4)).toBe("73%");
    expect(importChipLabel("done", 100)).toBe("Done");
  });
});
