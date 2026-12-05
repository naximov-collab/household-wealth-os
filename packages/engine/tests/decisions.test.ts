import { describe, expect, it } from "vitest";
import { buildDecisions, decisionShape, type DecisionInput } from "../src/decisions.js";
import { swingRuleHistory, swingRuleNow, type SwingRule } from "../src/swingRule.js";
import type { DailyBar } from "../src/tape.js";

const rule: SwingRule = { sellRsi: 70, backRsi: 50, maxDays: 60 };

function holding(symbol: string, name: string, valueGbp: number) {
  return { symbol, name, valueGbp, accounts: [{ owner: "Alex", account: "ISA", valueGbp }] };
}

/** A book shaped like the household's: two big names and a long tail. */
const book = [
  holding("TSLA", "Tesla", 47_000),
  holding("SPCX", "SpaceX", 20_000),
  holding("HBR.L", "Harbour Energy", 6_000),
  holding("UI", "Ubiquiti", 5_000),
  holding("ASML", "ASML", 4_000),
  holding("ADBE", "Adobe", 3_000),
  ...Array.from({ length: 12 }, (_, i) => holding(`T${i}`, `Tail ${i}`, i < 4 ? 400 : 1_800)),
];

const calm = { rsi: 55, sellSignal: false, backSignal: false, lastDay: "2026-11-26", lastClose: 100 };

function input(over: Partial<DecisionInput> = {}): DecisionInput {
  return {
    today: "2026-11-27",
    holdings: book,
    policy: { actionsPerWeek: 3, tailPct: 0.01, tailPrompt: false, swingSlicePct: 0.25, swing: rule },
    swingNow: { TSLA: calm, SPCX: calm },
    swingEvidence: {},
    reviews: [],
    signals: [],
    openSwings: [],
    previousKeys: [],
    hidden: [],
    ...over,
  };
}

const teslaLoss = {
  rule: { open: false, n: 24922, mean: -0.0061, t: -2.01 },
  name: { n: 20, mean: -0.0862, win: 0.35 },
};
const paying = {
  rule: { open: true, n: 9000, mean: 0.012, t: 2.6 },
  name: { n: 12, mean: 0.03, win: 0.6 },
};
const hot = { rsi: 76, sellSignal: true, backSignal: false, lastDay: "2026-11-26", lastClose: 400 };

describe("weekly decisions", () => {
  it("never asks to trim a name for its size, and says all clear", () => {
    const board = buildDecisions(input());
    expect(board.actions).toEqual([]);
    expect(board.allClear).toBe(true);
    expect(board.shape.top[0]).toMatchObject({ name: "Tesla" });
    expect(board.shape.top[0]!.weight).toBeGreaterThan(0.45);
  });

  it("keeps a swing trim whose history lost money as context, with the loss quoted", () => {
    const board = buildDecisions(input({ swingNow: { TSLA: hot }, swingEvidence: { TSLA: teslaLoss } }));
    expect(board.actions).toEqual([]);
    expect(board.context[0]?.label).toMatch(/RSI 76/);
    expect(board.context[0]?.why).toMatch(/20 past swings lost 8\.6% each after costs, 35% ended ahead/);
  });

  it("makes a swing trim an action only when the rule and the name's own history both paid", () => {
    const board = buildDecisions(input({ swingNow: { TSLA: hot }, swingEvidence: { TSLA: paying } }));
    expect(board.actions).toHaveLength(1);
    expect(board.actions[0]).toMatchObject({ kind: "swing-trim", badge: "tested-edge", amountGbp: 11_750, account: "ISA" });
  });

  it("keeps a trim on while RSI hovers just under the line, and drops it 5 points under", () => {
    const hovering = { ...hot, rsi: 67, sellSignal: false };
    const kept = buildDecisions(
      input({ swingNow: { TSLA: hovering }, swingEvidence: { TSLA: paying }, previousKeys: ["swing-trim:TSLA"] }),
    );
    expect(kept.actions.map((a) => a.key)).toEqual(["swing-trim:TSLA"]);
    const cooled = buildDecisions(
      input({ swingNow: { TSLA: { ...hovering, rsi: 64 } }, swingEvidence: { TSLA: paying }, previousKeys: ["swing-trim:TSLA"] }),
    );
    expect(cooled.actions).toEqual([]);
  });

  it("raises the buy-back once a sold slice reaches the buy-back line", () => {
    const sold = { symbol: "TSLA", name: "Tesla", soldDay: "2026-11-02", soldPrice: 420, amountGbp: 11_000, owner: "Alex", account: "ISA" };
    const waiting = buildDecisions(input({ openSwings: [sold] }));
    expect(waiting.actions).toEqual([]);
    const due = buildDecisions(
      input({ openSwings: [sold], swingNow: { TSLA: { ...calm, rsi: 48, backSignal: true, lastClose: 380 } } }),
    );
    expect(due.actions[0]).toMatchObject({ kind: "buy-back", badge: "your-rule", amountGbp: 11_000 });
    expect(due.actions[0]!.why).toMatch(/about 10\.5% more shares/);
  });

  it("groups tiny positions into one monthly prompt, and the switch turns it off", () => {
    const on = buildDecisions(input({ policy: { ...input().policy, tailPrompt: true } }));
    expect(on.actions).toHaveLength(1);
    expect(on.actions[0]).toMatchObject({ kind: "decide-tail", key: "decide-tail:2026-11", name: "4 tiny positions" });
    expect(buildDecisions(input()).actions).toEqual([]);
  });

  it("turns only tested signals into actions, and cancels a tested buy against a tested sell", () => {
    const untested = buildDecisions(
      input({ signals: [{ symbol: "UI", side: "exit", label: "Trend broken", why: "Weekly trend broken.", open: false }] }),
    );
    expect(untested.actions).toEqual([]);
    expect(untested.context[0]?.label).toBe("Watch: Trend broken");
    const mixed = buildDecisions(
      input({
        swingNow: { TSLA: hot },
        swingEvidence: { TSLA: paying },
        signals: [{ symbol: "TSLA", side: "add", label: "Turned", why: "Turning up.", open: true }],
      }),
    );
    expect(mixed.actions).toEqual([]);
    expect(mixed.context.map((c) => c.label)).toContain("Mixed signals");
  });

  it("puts reviews before trades, holds the rest over the weekly budget, and respects snoozes", () => {
    const reviews = Array.from({ length: 3 }, (_, i) => ({ id: `r${i}`, symbol: null, name: `Name ${i}`, why: "Review due." }));
    const board = buildDecisions(input({ reviews, swingNow: { TSLA: hot }, swingEvidence: { TSLA: paying } }));
    expect(board.actions.map((a) => a.kind)).toEqual(["review", "review", "review"]);
    expect(board.waiting).toBe(1);
    const snoozed = buildDecisions(
      input({ reviews, hidden: [{ key: "review:r0", until: "2026-12-04" }, { key: "review:r1", until: "2026-11-20" }] }),
    );
    expect(snoozed.actions.map((a) => a.key)).toEqual(["review:r1", "review:r2"]);
  });

  it("gives every holding one status, most pressing first", () => {
    const board = buildDecisions(
      input({
        swingNow: { TSLA: hot, SPCX: calm },
        swingEvidence: { TSLA: teslaLoss },
        reviews: [{ id: "r1", symbol: "UI", name: "Ubiquiti", why: "Review due." }],
      }),
    );
    expect(board.holdings.slice(0, 3).map((h) => [h.symbol, h.status])).toEqual([
      ["UI", "review"],
      ["TSLA", "watch"],
      ["SPCX", "ok"],
    ]);
    expect(board.holdings).toHaveLength(book.length);
    expect(board.holdings.find((h) => h.symbol === "TSLA")?.note).toMatch(/RSI 76/);
    expect(board.holdings.find((h) => h.symbol === "TSLA")?.lean).toBe("weak");
    const mixed = buildDecisions(
      input({
        signals: [
          { symbol: "UI", side: "add", label: "Turned", why: "Turning up.", open: false },
          { symbol: "ASML", side: "exit", label: "Trend broken", why: "Broken.", open: false },
        ],
      }),
    );
    expect(mixed.holdings.find((h) => h.symbol === "UI")?.lean).toBe("up");
    expect(mixed.holdings.find((h) => h.symbol === "ASML")?.lean).toBe("weak");
    expect(mixed.holdings.find((h) => h.symbol === "SPCX")?.lean).toBeNull();
  });

  it("counts the book's effective bets", () => {
    const shape = decisionShape([holding("A", "A", 50), holding("B", "B", 50)], 0.01);
    expect(shape.effectiveBets).toBeCloseTo(2);
  });
});

describe("swing rule", () => {
  function bars(closes: number[]): DailyBar[] {
    const d = new Date(Date.UTC(2024, 0, 1));
    return closes.map((c) => {
      d.setUTCDate(d.getUTCDate() + 1);
      return [d.toISOString().slice(0, 10), c, c, c, c, 1];
    });
  }

  it("sells early in a hot run, buys back when RSI cools, and leaves an open swing out", () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
    const down = Array.from({ length: 30 }, (_, i) => 178 - i * 2);
    const trades = swingRuleHistory(bars([...up, ...down]), rule, 0.015);
    expect(trades).toHaveLength(1);
    // Sold as the run started and bought back higher on the way down: the Tesla pattern.
    expect(trades[0]!.backPrice).toBeGreaterThan(trades[0]!.sellPrice);
    expect(trades[0]!.gain).toBeLessThan(0);
    expect(trades[0]!.gain).toBeCloseTo(trades[0]!.sellPrice / trades[0]!.backPrice - 1 - 0.015, 6);
    expect(swingRuleHistory(bars(up), rule, 0.015)).toEqual([]);
  });

  it("needs two closes over the line before it signals a sale", () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
    expect(swingRuleNow(bars(up), rule).sellSignal).toBe(true);
    const flat = Array.from({ length: 40 }, (_, i) => 100 + (i % 2));
    expect(swingRuleNow(bars(flat), rule).sellSignal).toBe(false);
  });
});
