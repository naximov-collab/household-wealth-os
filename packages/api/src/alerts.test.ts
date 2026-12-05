import { describe, expect, it } from "vitest";
import {
  evaluateAlertsForSymbols,
  listAlertRules,
  listAlerts,
  markAlertRead,
  revokeAlertProfile,
  syncAlertRules,
  unreadAlertCount,
} from "./alerts";

type RuleRow = {
  id: string;
  symbol: string;
  kind: string;
  threshold: number;
  enabled: number;
  updated_at: string;
};

type AlertRow = {
  id: string;
  symbol: string;
  kind: string;
  message: string;
  fired_at: string;
  read_at: string | null;
  rule_id: string | null;
};

function fakeAlertsDb() {
  const rules: RuleRow[] = [];
  const alerts: AlertRow[] = [];
  const symbols = new Set<string>();
  const bars = new Map<string, string>();

  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          if (sql.includes("COUNT(*)") && sql.includes("read_at IS NULL")) {
            return { n: alerts.filter((a) => !a.read_at).length } as T;
          }
          if (sql.includes("SELECT id FROM alerts") && sql.includes("rule_id")) {
            const ruleId = args[0] as string;
            const hit = alerts.find((a) => a.rule_id === ruleId);
            return hit ? ({ id: hit.id } as T) : null;
          }
          if (sql.includes("FROM bars WHERE symbol")) {
            const sym = args[0] as string;
            const series = bars.get(sym);
            if (!series) return null;
            return {
              symbol: sym,
              series,
              currency: "USD",
              updated_at: new Date().toISOString(),
            } as T;
          }
          return null;
        },
        async all<T>(): Promise<{ results: T[] }> {
          if (sql.includes("FROM alert_rules")) {
            return {
              results: rules.filter((r) => r.enabled === 1) as T[],
            };
          }
          if (sql.includes("FROM alerts")) {
            const limit = (args[0] as number) ?? 50;
            let rows = [...alerts].sort((a, b) =>
              b.fired_at.localeCompare(a.fired_at),
            );
            if (sql.includes("read_at IS NULL")) {
              rows = rows.filter((a) => !a.read_at);
            }
            return { results: rows.slice(0, limit) as T[] };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes("DELETE FROM alert_rules")) {
            rules.length = 0;
            return { meta: { changes: 1 } };
          }
          if (sql.includes("DELETE FROM alerts")) {
            alerts.length = 0;
            return { meta: { changes: 1 } };
          }
          if (sql.includes("INSERT INTO alert_rules")) {
            const [id, symbol, kind, threshold, , updatedAt] = args as [
              string,
              string,
              string,
              number,
              number,
              string,
            ];
            rules.push({
              id,
              symbol,
              kind,
              threshold,
              enabled: 1,
              updated_at: updatedAt,
            });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("INSERT INTO alerts")) {
            const [id, symbol, kind, message, firedAt, ruleId] = args as [
              string,
              string,
              string,
              string,
              string,
              string,
            ];
            alerts.push({
              id,
              symbol,
              kind,
              message,
              fired_at: firedAt,
              read_at: null,
              rule_id: ruleId,
            });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("INSERT INTO symbols")) {
            symbols.add(args[0] as string);
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE alerts SET read_at")) {
            const [now, id] = args as [string, string];
            const row = alerts.find((a) => a.id === id && a.read_at == null);
            if (!row) return { meta: { changes: 0 } };
            row.read_at = now;
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return stmt;
    },
    setBars(symbol: string, seriesJson: string) {
      bars.set(symbol, seriesJson);
    },
  };

  return { db: db as unknown as D1Database, rules, alerts };
}

/** Minimal declining series so RSI fires below threshold. */
function weakTapeJson(): string {
  const bars: Array<[string, number, number, number, number, number]> = [];
  for (let i = 0; i < 260; i++) {
    const close = 100 - i * 0.35;
    bars.push([
      `2024-01-${String((i % 28) + 1).padStart(2, "0")}`,
      close,
      close + 1,
      close - 1,
      close,
      100,
    ]);
  }
  return JSON.stringify(bars);
}

describe("alert centre", () => {
  it("syncs rules and evaluates alerts after tape refresh", async () => {
    const { db, alerts } = fakeAlertsDb();
    db.setBars("TSLA", weakTapeJson());

    await syncAlertRules(db, [
      { id: "r1", symbol: "TSLA", kind: "rsi-below", threshold: 35 },
    ]);

    const rules = await listAlertRules(db);
    expect(rules).toHaveLength(1);

    const result = await evaluateAlertsForSymbols(db, ["TSLA"]);
    expect(result.inserted).toBe(1);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.symbol).toBe("TSLA");
  });

  it("revoke clears rules and alerts", async () => {
    const { db, alerts, rules } = fakeAlertsDb();
    await syncAlertRules(db, [
      { id: "r1", symbol: "NVDA", kind: "rsi-above", threshold: 70 },
    ]);
    alerts.push({
      id: "a1",
      symbol: "NVDA",
      kind: "rsi-above",
      message: "test",
      fired_at: new Date().toISOString(),
      read_at: null,
      rule_id: "r1",
    });

    await revokeAlertProfile(db);
    expect(rules).toHaveLength(0);
    expect(alerts).toHaveLength(0);
    expect(await listAlertRules(db)).toHaveLength(0);
    expect(await listAlerts(db)).toHaveLength(0);
    expect(await unreadAlertCount(db)).toBe(0);
  });

  it("empty sync does not delete existing rules unless replace is set", async () => {
    const { db, rules } = fakeAlertsDb();
    await syncAlertRules(db, [
      { id: "r1", symbol: "TSLA", kind: "rsi-below", threshold: 35 },
    ]);
    expect(rules).toHaveLength(1);
    await syncAlertRules(db, []);
    expect(rules).toHaveLength(1);
    await syncAlertRules(db, [], { replace: true });
    expect(rules).toHaveLength(0);
  });

  it("does not re-insert an alert after it was marked read", async () => {
    const { db, alerts } = fakeAlertsDb();
    db.setBars("TSLA", weakTapeJson());
    await syncAlertRules(db, [
      { id: "r1", symbol: "TSLA", kind: "rsi-below", threshold: 35 },
    ]);
    expect((await evaluateAlertsForSymbols(db, ["TSLA"])).inserted).toBe(1);
    expect(alerts).toHaveLength(1);
    const id = alerts[0]!.id;
    expect(await markAlertRead(db, id)).toBe(true);
    expect((await evaluateAlertsForSymbols(db, ["TSLA"])).inserted).toBe(0);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.read_at).toBeTruthy();
  });
});
