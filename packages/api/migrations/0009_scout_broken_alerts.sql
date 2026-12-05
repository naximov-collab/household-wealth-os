-- Phone notifications come only from the Scout weekly scan: a holding whose
-- weekly trend is "broken". One row per holding already notified, so each break
-- fires once; the row is removed when the scan stops calling it broken (or it
-- is no longer held), so a fresh break fires again. Symbols and dates only.
CREATE TABLE IF NOT EXISTS scout_broken_notified (
  symbol TEXT PRIMARY KEY NOT NULL,
  as_of TEXT NOT NULL,
  fired_at TEXT NOT NULL
);

-- Price-move alerts are retired: their threshold and dedupe keys are no longer read.
DROP TABLE IF EXISTS move_alerts_fired;
DROP TABLE IF EXISTS push_settings;
