import { describe, expect, it } from "vitest";
import type { Decision } from "@investment-tracker/engine";
import { journalEntryFor, scoreSuggestions, withShown, withStatus, type DecisionLogFile } from "./decisionLog";

const empty: DecisionLogFile = { entries: [], hidden: [], openSwings: [], lastKeys: [] };

const trim: Decision = {
  key: "swing-trim:TSLA",
  kind: "swing-trim",
  badge: "tested-edge",
  symbol: "TSLA",
  name: "Tesla",
  amountGbp: 11_000,
  owner: "Alex",
  account: "ISA",
  price: 420,
  why: "RSI 76.",
};

describe("decision log", () => {
  it("logs each shown action once, with its price and reason", () => {
    const once = withShown(empty, [trim], "2026-11-27");
    const twice = withShown(once, [trim], "2026-11-28");
    expect(twice).toBe(once);
    expect(once.entries).toEqual([
      expect.objectContaining({ key: "swing-trim:TSLA", day: "2026-11-27", price: 420, status: "shown" }),
    ]);
    expect(once.lastKeys).toEqual(["swing-trim:TSLA"]);
  });

  it("hides a done action for 30 days and tracks the sold slice until it is bought back", () => {
    const shown = withShown(empty, [trim], "2026-11-27");
    const done = withStatus(shown, trim, "done", "2026-11-27");
    expect(done.hidden).toEqual([{ key: "swing-trim:TSLA", until: "2026-12-27" }]);
    expect(done.openSwings).toEqual([
      { symbol: "TSLA", name: "Tesla", soldDay: "2026-11-27", soldPrice: 420, amountGbp: 11_000, owner: "Alex", account: "ISA" },
    ]);
    const back: Decision = { ...trim, key: "buy-back:TSLA:2026-11-27", kind: "buy-back", badge: "your-rule" };
    expect(withStatus(done, back, "done", "2026-12-10").openSwings).toEqual([]);
  });

  it("snoozes for a week", () => {
    expect(withStatus(empty, trim, "snoozed", "2026-11-27").hidden).toEqual([{ key: "swing-trim:TSLA", until: "2026-12-04" }]);
  });

  it("writes a done trade to the Decisions journal, and nothing for a review", () => {
    const entry = journalEntryFor(trim, "2026-11-27T10:00:00Z");
    expect(entry).toMatchObject({ symbol: "TSLA", action: "swing-sell", owner: "Alex", account: "ISA", sizeNote: "about £11,000", outcome: "pending" });
    expect(journalEntryFor({ ...trim, kind: "review", key: "review:r1" }, "2026-11-27T10:00:00Z")).toBeNull();
  });

  it("scores suggestions by whether the price then moved the way they needed", () => {
    const shown = withShown(empty, [trim, { ...trim, key: "add:UI", kind: "add", symbol: "UI", name: "Ubiquiti", price: 500 }], "2026-11-20");
    const scores = scoreSuggestions(shown.entries, { TSLA: 399, UI: 480 }, "2026-11-27");
    expect(scores.map((s) => [s.name, s.rightWay])).toEqual([
      ["Tesla", true],
      ["Ubiquiti", false],
    ]);
    expect(scoreSuggestions(shown.entries, { TSLA: 399 }, "2026-11-20")).toEqual([]);
  });
});
