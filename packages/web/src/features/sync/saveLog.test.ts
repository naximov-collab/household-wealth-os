import { describe, expect, it } from "vitest";
import { SAVE_LOG_MAX, appendSaveLog, describeSave, parseSaveLog, sectionLabel, type SaveLogEntry } from "./saveLog";

const entry = (over: Partial<SaveLogEntry> = {}): SaveLogEntry => ({
  at: "2026-11-19T18:02:31.000Z",
  ok: true,
  totalMs: 1300,
  prepareMs: 40,
  downloadMs: 0,
  encryptMs: 250,
  uploadMs: 900,
  applyMs: 110,
  attempts: 1,
  kb: 195,
  sections: ["wealth-os-holding-overrides-v1"],
  ...over,
});

describe("saveLog", () => {
  it("names the slow parts, biggest first, and extra tries", () => {
    expect(describeSave(entry())).toBe("1.3 s · upload 0.9 s · encrypt 0.3 s");
    expect(describeSave(entry({ totalMs: 36_400, downloadMs: 4_000, attempts: 2 }))).toBe(
      "36 s · download 4.0 s · upload 0.9 s · encrypt 0.3 s · 2 tries",
    );
  });

  it("says when the upload started late", () => {
    expect(describeSave(entry({ waitMs: 24_000 }))).toBe("waited 24 s, then 1.3 s · upload 0.9 s · encrypt 0.3 s");
    expect(describeSave(entry({ waitMs: 400 }))).toBe("1.3 s · upload 0.9 s · encrypt 0.3 s");
  });

  it("keeps the newest saves only and survives bad stored text", () => {
    let log: SaveLogEntry[] = [];
    for (let i = 0; i < SAVE_LOG_MAX + 3; i++) log = appendSaveLog(log, entry({ totalMs: i }));
    expect(log).toHaveLength(SAVE_LOG_MAX);
    expect(log[0].totalMs).toBe(SAVE_LOG_MAX + 2);
    expect(parseSaveLog("not json")).toEqual([]);
    expect(parseSaveLog(JSON.stringify(log))).toHaveLength(SAVE_LOG_MAX);
  });

  it("gives sections plain names", () => {
    expect(sectionLabel("wealth-os-holding-overrides-v1")).toBe("Holding adjustments");
    expect(sectionLabel("wealth-os-tax-v1")).toBe("tax");
  });
});
