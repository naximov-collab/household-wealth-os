-- Compact Scout RSI / drawdown / momentum overlay (desktop job → one row).
-- Public market scores only; no quantities or household amounts.
CREATE TABLE IF NOT EXISTS scout_tape_scores (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  as_of TEXT NOT NULL,
  session_day TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
