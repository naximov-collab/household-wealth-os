-- Weekly-candle verdicts for holdings, worked out by the Worker's nightly tape
-- cron from the daily bars it already stores. Holdings alerts no longer wait
-- for the home computer's scan. Symbols, dates and chart facts only.
CREATE TABLE IF NOT EXISTS held_weekly (
  symbol TEXT PRIMARY KEY NOT NULL,
  -- Last daily bar the verdict was read from (YYYY-MM-DD).
  as_of TEXT NOT NULL,
  kind TEXT NOT NULL,
  weekly_rsi REAL,
  eight_week_return REAL,
  below_high_3y REAL,
  above_40w INTEGER,
  weeks INTEGER NOT NULL,
  computed_at TEXT NOT NULL
);

-- One row per watchdog warning already sent (e.g. the nightly scan going stale),
-- so each warning reaches the phone once.
CREATE TABLE IF NOT EXISTS watchdog_notified (
  key TEXT PRIMARY KEY NOT NULL,
  fired_at TEXT NOT NULL
);
