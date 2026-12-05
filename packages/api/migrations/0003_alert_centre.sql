-- Symbol-level alert rules and fired alerts — no quantities, amounts, owners or account names.
CREATE TABLE IF NOT EXISTS alert_rules (
  id TEXT PRIMARY KEY NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (
    kind IN (
      'rsi-below',
      'rsi-above',
      'drawdown-at-least',
      'ma-golden-cross',
      'ma-death-cross'
    )
  ),
  threshold REAL NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS alert_rules_symbol ON alert_rules(symbol);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  fired_at TEXT NOT NULL,
  read_at TEXT,
  rule_id TEXT
);

CREATE INDEX IF NOT EXISTS alerts_unread ON alerts(read_at, fired_at DESC);
CREATE INDEX IF NOT EXISTS alerts_symbol ON alerts(symbol);
