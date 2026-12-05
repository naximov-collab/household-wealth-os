-- Opaque encrypted household blob. Worker never inspects ciphertext.
CREATE TABLE IF NOT EXISTS household_blob (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_client_id TEXT,
  byte_length INTEGER NOT NULL
);

-- Symbols-only market tape (public Yahoo data). Prefer wrangler migrations.
CREATE TABLE IF NOT EXISTS symbols (
  symbol TEXT PRIMARY KEY NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('held', 'closed', 'watch', 'benchmark')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bars (
  symbol TEXT PRIMARY KEY NOT NULL,
  series TEXT NOT NULL,
  currency TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (symbol) REFERENCES symbols(symbol)
);

CREATE INDEX IF NOT EXISTS bars_updated_at ON bars(updated_at);
CREATE INDEX IF NOT EXISTS symbols_updated_at ON symbols(updated_at);

-- Symbol-level alert rules and fired alerts (see migrations/0003_alert_centre.sql).
CREATE TABLE IF NOT EXISTS alert_rules (
  id TEXT PRIMARY KEY NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL,
  threshold REAL NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  fired_at TEXT NOT NULL,
  read_at TEXT,
  rule_id TEXT
);

CREATE TABLE IF NOT EXISTS instruments (
  symbol TEXT PRIMARY KEY NOT NULL,
  name TEXT,
  exchange TEXT,
  currency TEXT,
  quote_type TEXT,
  sector TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS instruments_updated_at ON instruments(updated_at);
