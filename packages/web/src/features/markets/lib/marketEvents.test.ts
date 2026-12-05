import { afterEach, describe, expect, it, vi } from "vitest";
import {
  daysUntilEvent,
  demoEarningsEvents,
  fetchMarketEvents,
} from "@/features/markets/lib/marketEvents";

describe("demoEarningsEvents", () => {
  it("returns upcoming Demo earnings for preferred names", () => {
    const rows = demoEarningsEvents(["TSLA", "SHOP", "AVGO"]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.kind === "earnings")).toBe(true);
    expect(rows[0]!.symbol).toBe("TSLA");
    expect(daysUntilEvent(rows[0]!.date)).toBeGreaterThanOrEqual(0);
  });
});

describe("fetchMarketEvents", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses one request while two callers ask for the same names", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return new Response(JSON.stringify({ events: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    const [a, b] = await Promise.all([
      fetchMarketEvents(["ZZB", "ZZA"], { withinDays: 12 }),
      fetchMarketEvents(["ZZA", "ZZB"], { withinDays: 12 }),
    ]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);
  });

  it("reuses a successful calendar for a second ask", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return new Response(
          JSON.stringify({
            events: [
              {
                symbol: "QQQTEST",
                kind: "earnings",
                date: "2099-01-01",
                name: null,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const first = await fetchMarketEvents(["QQQTEST"], { withinDays: 9 });
    const second = await fetchMarketEvents(["QQQTEST"], { withinDays: 9 });
    expect(calls).toBe(1);
    expect(second).toEqual(first);
    expect(second[0]?.symbol).toBe("QQQTEST");
  });

  it("asks again when the calendar request failed", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return new Response("no", { status: 503 });
      }),
    );
    await fetchMarketEvents(["FAILTEST"], { withinDays: 8 });
    await fetchMarketEvents(["FAILTEST"], { withinDays: 8 });
    expect(calls).toBe(2);
  });
});
