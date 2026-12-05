import { describe, expect, it } from "vitest";
import { syncSymbols } from "./symbols";

function recordingDb() {
  const runs: Array<{ sql: string; binds: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...binds: unknown[]) {
          runs.push({ sql, binds });
          return { run: async () => ({ success: true, meta: { changes: 1 } }) };
        },
      };
    },
  } as unknown as D1Database;
  return { db, runs };
}

describe("syncSymbols", () => {
  it("sets each listed symbol to exactly the label sent, skipping bad tickers", async () => {
    const { db, runs } = recordingDb();
    const result = await syncSymbols(db, [
      { symbol: "TSLA", source: "held" },
      { symbol: "bad ticker!", source: "watch" },
      { symbol: "VWRL.L", source: "benchmark" },
    ]);
    expect(result.upserted).toBe(2);
    const upserts = runs.filter((r) => r.sql.includes("INSERT INTO symbols"));
    expect(upserts.map((r) => r.binds.slice(0, 2))).toEqual([
      ["TSLA", "held"],
      ["VWRL.L", "benchmark"],
    ]);
    // No sticky precedence any more: the stored label is replaced outright.
    expect(upserts[0].sql).toContain("source = excluded.source");
  });

  it("held wins when the same symbol is both held and a benchmark", async () => {
    const { db, runs } = recordingDb();
    await syncSymbols(db, [
      { symbol: "VWRL.L", source: "benchmark" },
      { symbol: "VWRL.L", source: "held" },
    ]);
    expect(runs[0].binds.slice(0, 2)).toEqual(["VWRL.L", "held"]);
  });

  it("drops names no longer held or watched to closed", async () => {
    const { db, runs } = recordingDb();
    const result = await syncSymbols(db, [
      { symbol: "TSLA", source: "held" },
      { symbol: "AAPL", source: "watch" },
    ]);
    const demote = runs.find((r) => r.sql.includes("UPDATE symbols SET source = 'closed'"));
    expect(demote).toBeDefined();
    expect(JSON.parse(String(demote!.binds[1]))).toEqual(["TSLA", "AAPL"]);
    expect(result.demoted).toBe(1);
  });

  it("never demotes from a device that has not loaded the book yet", async () => {
    const { db, runs } = recordingDb();
    await syncSymbols(db, [
      { symbol: "VWRL.L", source: "benchmark" },
      { symbol: "AAPL", source: "watch" },
    ]);
    expect(runs.some((r) => r.sql.includes("UPDATE symbols"))).toBe(false);
  });
});
