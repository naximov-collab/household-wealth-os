-- Phone notifications (Web Push) and market-hours move alerts.
-- Symbols, thresholds and push endpoints only — no quantities, amounts, owners or account names.

-- One row per device that turned notifications on. The endpoint is a
-- capability URL at Apple / Google / Mozilla; p256dh + auth encrypt payloads to that device.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0
);

-- Household-wide alert settings (single row). move_pct = 0 turns move alerts off.
CREATE TABLE IF NOT EXISTS push_settings (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  move_pct REAL NOT NULL DEFAULT 4,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO push_settings (id, move_pct, updated_at)
VALUES (1, 4, '1970-01-01T00:00:00.000Z');

-- Move alerts already sent: `trading day|symbol|up or down|step`, so each
-- step fires once per session. Pruned after a week by the cron.
CREATE TABLE IF NOT EXISTS move_alerts_fired (
  key TEXT PRIMARY KEY NOT NULL,
  fired_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS move_alerts_fired_at ON move_alerts_fired(fired_at);

-- Repair: tape refreshes used to stamp every symbol 'benchmark', and that label
-- never gave way, so held and watched names were indistinguishable. Only the two
-- Performance benchmarks keep it; the household's next sync re-marks held / watch.
UPDATE symbols SET source = 'closed'
WHERE source = 'benchmark' AND symbol NOT IN ('VWRL.L', 'VUAG.L');
