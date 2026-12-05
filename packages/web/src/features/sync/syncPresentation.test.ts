import { describe, expect, it } from "vitest";
import {
  idleSyncClock,
  rawSyncTone,
  stepSyncPresentation,
  SYNC_HOLD_SAVED_MS,
  SYNC_MIN_SAVING_MS,
  SYNC_SHOW_AFTER_MS,
  unsavedWarning,
} from "./syncPresentation";

describe("rawSyncTone", () => {
  it("stays quiet in Demo and while first connecting", () => {
    expect(
      rawSyncTone({
        isDemo: true,
        available: false,
        dirty: true,
        lastError: "nope",
      }),
    ).toBe("quiet");
    expect(
      rawSyncTone({
        isDemo: false,
        available: false,
        dirty: false,
        lastError: null,
      }),
    ).toBe("quiet");
  });

  it("maps dirty, offline, and failed push", () => {
    expect(
      rawSyncTone({
        isDemo: false,
        available: true,
        dirty: true,
        lastError: null,
      }),
    ).toBe("saving");
    expect(
      rawSyncTone({
        isDemo: false,
        available: false,
        dirty: false,
        lastError: "unreachable",
      }),
    ).toBe("offline");
    expect(
      rawSyncTone({
        isDemo: false,
        available: false,
        dirty: true,
        lastError: "Push failed",
      }),
    ).toBe("error");
  });
});

describe("stepSyncPresentation", () => {
  it("does not show Saving for a blink-length dirty flag", () => {
    const pending = stepSyncPresentation(0, "saving", idleSyncClock);
    expect(pending.tone).toBe("quiet");
    const stillQuiet = stepSyncPresentation(
      SYNC_SHOW_AFTER_MS - 1,
      "saving",
      pending,
    );
    expect(stillQuiet.tone).toBe("quiet");
    const gone = stepSyncPresentation(SYNC_SHOW_AFTER_MS, "quiet", stillQuiet);
    expect(gone.tone).toBe("quiet");
  });

  it("shows Saving after the hold, then Saved, then quiet", () => {
    const pending = stepSyncPresentation(0, "saving", idleSyncClock);
    const saving = stepSyncPresentation(SYNC_SHOW_AFTER_MS, "saving", pending);
    expect(saving.tone).toBe("saving");

    const stillSaving = stepSyncPresentation(
      SYNC_SHOW_AFTER_MS + 10,
      "quiet",
      saving,
    );
    expect(stillSaving.tone).toBe("saving");

    const saved = stepSyncPresentation(
      SYNC_SHOW_AFTER_MS + SYNC_MIN_SAVING_MS,
      "quiet",
      stillSaving,
    );
    expect(saved.tone).toBe("saved");

    const held = stepSyncPresentation(
      saved.savedAt! + SYNC_HOLD_SAVED_MS - 1,
      "quiet",
      saved,
    );
    expect(held.tone).toBe("saved");

    const quiet = stepSyncPresentation(
      saved.savedAt! + SYNC_HOLD_SAVED_MS,
      "quiet",
      held,
    );
    expect(quiet.tone).toBe("quiet");
  });

  it("surfaces offline and error immediately", () => {
    expect(stepSyncPresentation(0, "offline", idleSyncClock).tone).toBe(
      "offline",
    );
    expect(stepSyncPresentation(0, "error", idleSyncClock).tone).toBe("error");
  });
});

describe("unsavedWarning", () => {
  const base = {
    isDemo: false,
    dirty: true,
    unsavedSince: "2026-09-01T05:10:00.000Z",
    lastError: "Household key HTTP 503",
    now: Date.parse("2026-09-01T05:21:00.000Z"),
  };

  it("warns once changes have been unsaved for ten minutes", () => {
    expect(unsavedWarning(base)).toEqual({
      since: "2026-09-01T05:10:00.000Z",
      reason: "Household key HTTP 503",
    });
  });

  it("still warns on a short visit weeks later — the clock is not per visit", () => {
    const later = { ...base, now: Date.parse("2026-11-15T19:00:30.000Z") };
    expect(unsavedWarning(later)?.since).toBe("2026-09-01T05:10:00.000Z");
  });

  it("stays quiet for a normal save in progress", () => {
    expect(
      unsavedWarning({ ...base, now: Date.parse("2026-09-01T05:12:00.000Z") }),
    ).toBeNull();
  });

  it("stays quiet when everything is saved, in Demo, or without a start time", () => {
    expect(unsavedWarning({ ...base, dirty: false })).toBeNull();
    expect(unsavedWarning({ ...base, isDemo: true })).toBeNull();
    expect(unsavedWarning({ ...base, unsavedSince: null })).toBeNull();
    expect(unsavedWarning({ ...base, unsavedSince: "garbage" })).toBeNull();
  });
});
