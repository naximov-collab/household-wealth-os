import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCOUT_LENSES,
  FIT_FADE_DROP,
  FIT_JUMP,
  detectFadePrompts,
  detectNewShortlistCues,
  fadeKeepId,
  newShortlistCueId,
  rollShortlistMemory,
  scoutBoardKey,
  scoutTapePublishId,
  scoresFromShortlist,
} from "./watchFit";

const shortlist = [
  { symbol: "NOVO-B.CO", name: "Novo Nordisk", fitScore: 82 },
  { symbol: "ASML", name: "ASML Holding", fitScore: 70 },
  { symbol: "AVGO", name: "Broadcom", fitScore: 61 },
];

describe("detectNewShortlistCues", () => {
  it("does not cue on the first look (baseline equals today)", () => {
    const scores = scoresFromShortlist(shortlist);
    const { baseline, memory } = rollShortlistMemory(null, {
      asOf: "2026-09-11",
      boardKey: scoutBoardKey(DEFAULT_SCOUT_LENSES, "all"),
      scores,
    });
    const cues = detectNewShortlistCues({
      shortlist,
      watchedSymbols: [],
      baseline,
      dismissedIds: [],
      asOf: "2026-09-11",
      publishedAsOf: memory.currentAsOf,
      previousAsOf: memory.previousAsOf,
    });
    expect(cues).toEqual([]);
  });

  it("does not cue on first paint when no overnight tape has published", () => {
    const cues = detectNewShortlistCues({
      shortlist,
      watchedSymbols: [],
      baseline: {},
      dismissedIds: [],
      asOf: "2026-09-11",
      publishedAsOf: null,
      previousAsOf: null,
    });
    expect(cues).toEqual([]);
  });

  it("cues a name that was not on yesterday’s board, and skips watched or dismissed", () => {
    const cues = detectNewShortlistCues({
      shortlist,
      watchedSymbols: ["asml"],
      baseline: { ASML: 70, AVGO: 60 },
      dismissedIds: [newShortlistCueId("AVGO", "2026-09-11")],
      asOf: "2026-09-11",
      publishedAsOf: "2026-09-11",
      previousAsOf: "2026-09-10",
    });
    expect(cues).toEqual([
      {
        symbol: "NOVO-B.CO",
        name: "Novo Nordisk",
        fitNow: 82,
        reason: "new",
      },
    ]);
  });

  it("cues when Fit jumped a lot, without adding the name", () => {
    const cues = detectNewShortlistCues({
      shortlist,
      watchedSymbols: [],
      baseline: { "NOVO-B.CO": 80, ASML: 68, AVGO: 40 },
      dismissedIds: [],
      asOf: "2026-09-11",
      publishedAsOf: "2026-09-11",
      previousAsOf: "2026-09-10",
    });
    expect(cues).toEqual([
      {
        symbol: "AVGO",
        name: "Broadcom",
        fitNow: 61,
        reason: "jumped",
        fitWas: 40,
      },
    ]);
    expect(61 - 40).toBeGreaterThanOrEqual(FIT_JUMP);
  });
});

describe("detectFadePrompts", () => {
  it("prompts only when Fit dropped a lot and checks are still waiting", () => {
    const rows = [
      {
        watchId: "waiting-fade",
        symbol: "ITX.MC",
        fitWhenAdded: 88,
        fitNow: 88 - FIT_FADE_DROP,
        checksWaiting: true,
      },
      {
        watchId: "ready",
        symbol: "ASML",
        fitWhenAdded: 95,
        fitNow: 60,
        checksWaiting: false,
      },
      {
        watchId: "small-drop",
        symbol: "SHOP",
        fitWhenAdded: 70,
        fitNow: 65,
        checksWaiting: true,
      },
    ];
    const prompts = detectFadePrompts({ rows, dismissedIds: [] });
    expect(prompts.map((p) => p.watchId)).toEqual(["waiting-fade"]);
  });

  it("does not prompt after Keep, and never implies a delete", () => {
    const prompts = detectFadePrompts({
      rows: [
        {
          watchId: "kept",
          symbol: "ITX.MC",
          fitWhenAdded: 90,
          fitNow: 50,
          checksWaiting: true,
        },
      ],
      dismissedIds: [fadeKeepId("kept")],
    });
    expect(prompts).toEqual([]);
  });
});

describe("scoutTapePublishId", () => {
  it("prefers the overlay session day and never invents a clock", () => {
    expect(scoutTapePublishId("2026-09-18", "2026-09-19T05:00:00.000Z")).toBe(
      "2026-09-18",
    );
    expect(scoutTapePublishId(null, "2026-09-19T05:00:00.000Z")).toBe(
      "2026-09-19T05:00:00.000Z",
    );
    expect(scoutTapePublishId(null, null)).toBeNull();
    expect(scoutTapePublishId("  ", "")).toBeNull();
  });
});

describe("rollShortlistMemory", () => {
  it("rolls yesterday into the baseline on a new tape day", () => {
    const first = rollShortlistMemory(null, {
      asOf: "2026-09-10",
      boardKey: "all::fallen-angel,quality-growth",
      scores: { ASML: 70 },
    });
    const next = rollShortlistMemory(first.memory, {
      asOf: "2026-09-11",
      boardKey: first.memory.boardKey,
      scores: { ASML: 70, "NOVO-B.CO": 82 },
    });
    expect(next.baseline).toEqual({ ASML: 70 });
    expect(first.memory.boardKey).toBe(
      scoutBoardKey(DEFAULT_SCOUT_LENSES, "all"),
    );
  });
});
