-- Symbols-only market tape (public Yahoo data). Quantities and amounts stay in the encrypted blob.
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

-- Seed the two Performance benchmarks so the first cron / tape read has work to do.
INSERT OR IGNORE INTO symbols (symbol, source, updated_at)
VALUES
  ('VWRL.L', 'benchmark', '1970-01-01T00:00:00.000Z'),
  ('VUAG.L', 'benchmark', '1970-01-01T00:00:00.000Z');
