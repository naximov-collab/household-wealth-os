-- Instrument master (public metadata per Yahoo symbol).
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
