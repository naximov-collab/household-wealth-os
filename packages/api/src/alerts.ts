/**
 * Server alert centre — symbol-level rules in D1, evaluated after tape refresh.
 */

import {
  evaluateSymbolAlertRules,
  type AlertRuleKind,
  type SymbolAlertRule,
} from "@investment-tracker/engine";
import { readTapeSeries } from "./tape";
import { isYahooSymbol } from "./yahoo";

export type AlertRow = {
  id: string;
  symbol: string;
  kind: string;
  message: string;
  fired_at: string;
  read_at: string | null;
  rule_id: string | null;
};

export type AlertRuleRow = {
  id: string;
  symbol: string;
  kind: AlertRuleKind;
  threshold: number;
  enabled: number;
  updated_at: string;
};

export async function listAlerts(
  db: D1Database,
  opts: { unreadOnly?: boolean; limit?: number } = {},
): Promise<AlertRow[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 100));
  const sql = opts.unreadOnly
    ? `SELECT id, symbol, kind, message, fired_at, read_at, rule_id
       FROM alerts WHERE read_at IS NULL
       ORDER BY fired_at DESC LIMIT ?`
    : `SELECT id, symbol, kind, message, fired_at, read_at, rule_id
       FROM alerts ORDER BY fired_at DESC LIMIT ?`;
  const rows = await db.prepare(sql).bind(limit).all<AlertRow>();
  return rows.results ?? [];
}

export async function listAlertRules(db: D1Database): Promise<AlertRuleRow[]> {
  const rows = await db
    .prepare(
      `SELECT id, symbol, kind, threshold, enabled, updated_at
       FROM alert_rules WHERE enabled = 1 ORDER BY symbol, kind`,
    )
    .all<AlertRuleRow>();
  return rows.results ?? [];
}

export async function syncAlertRules(
  db: D1Database,
  rules: SymbolAlertRule[],
  opts?: { replace?: boolean },
): Promise<{ synced: number }> {
  const now = new Date().toISOString();
  const valid = rules.filter(
    (r) =>
      r.id &&
      isYahooSymbol(r.symbol) &&
      isAlertKind(r.kind) &&
      Number.isFinite(r.threshold),
  );

  if (valid.length === 0 && opts?.replace !== true) {
    return { synced: 0 };
  }

  await db.prepare(`DELETE FROM alert_rules`).run();

  for (const rule of valid.slice(0, 120)) {
    await db
      .prepare(
        `INSERT INTO alert_rules (id, symbol, kind, threshold, enabled, updated_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .bind(rule.id, rule.symbol.toUpperCase(), rule.kind, rule.threshold, now)
      .run();
    await db
      .prepare(
        `INSERT INTO symbols (symbol, source, updated_at) VALUES (?, 'watch', ?)
         ON CONFLICT(symbol) DO UPDATE SET
           source = CASE WHEN symbols.source = 'held' THEN 'held' ELSE 'watch' END,
           updated_at = excluded.updated_at`,
      )
      .bind(rule.symbol.toUpperCase(), now)
      .run();
  }

  return { synced: valid.length };
}

export async function markAlertRead(
  db: D1Database,
  id: string,
): Promise<boolean> {
  if (!id) return false;
  const now = new Date().toISOString();
  const res = await db
    .prepare(`UPDATE alerts SET read_at = ? WHERE id = ? AND read_at IS NULL`)
    .bind(now, id)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function revokeAlertProfile(db: D1Database): Promise<void> {
  await db.prepare(`DELETE FROM alerts`).run();
  await db.prepare(`DELETE FROM alert_rules`).run();
}

export async function evaluateAlertsForSymbols(
  db: D1Database,
  symbols: string[],
): Promise<{ inserted: number; fired: Array<{ symbol: string; message: string }> }> {
  if (symbols.length === 0) return { inserted: 0, fired: [] };

  const allRules = await listAlertRules(db);
  let inserted = 0;
  const firedNow: Array<{ symbol: string; message: string }> = [];

  for (const symbol of symbols) {
    if (!isYahooSymbol(symbol)) continue;
    const rules = allRules.filter(
      (r) => r.symbol.toUpperCase() === symbol.toUpperCase(),
    );
    if (rules.length === 0) continue;

    const tape = await readTapeSeries(db, symbol);
    if (!tape || tape.bars.length < 30) continue;

    const engineRules: SymbolAlertRule[] = rules.map((r) => ({
      id: r.id,
      symbol: r.symbol,
      kind: r.kind,
      threshold: r.threshold,
    }));

    const fired = evaluateSymbolAlertRules(tape.bars, engineRules);
    for (const alert of fired) {
      const added = await insertAlertIfNew(db, alert);
      if (added) {
        inserted += 1;
        firedNow.push({ symbol: alert.symbol, message: alert.message });
      }
    }
  }

  return { inserted, fired: firedNow };
}

async function insertAlertIfNew(
  db: D1Database,
  alert: {
    ruleId: string;
    symbol: string;
    kind: AlertRuleKind;
    message: string;
  },
): Promise<boolean> {
  const dup = await db
    .prepare(`SELECT id FROM alerts WHERE rule_id = ? LIMIT 1`)
    .bind(alert.ruleId)
    .first<{ id: string }>();
  if (dup) return false;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO alerts (id, symbol, kind, message, fired_at, read_at, rule_id)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    )
    .bind(id, alert.symbol, alert.kind, alert.message, now, alert.ruleId)
    .run();
  return true;
}

function isAlertKind(kind: string): kind is AlertRuleKind {
  return (
    kind === "rsi-below" ||
    kind === "rsi-above" ||
    kind === "drawdown-at-least" ||
    kind === "ma-golden-cross" ||
    kind === "ma-death-cross"
  );
}

export async function unreadAlertCount(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM alerts WHERE read_at IS NULL`)
    .first<{ n: number }>();
  return row?.n ?? 0;
}
