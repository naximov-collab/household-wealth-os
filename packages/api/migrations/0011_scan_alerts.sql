-- Phone notifications now come from the Market scan: a share joining the list
-- ("list:SYM") and a holding whose momentum faded to the bottom 30%
-- ("faded:SYM"). One row per change already notified, removed when the share
-- leaves the list or recovers, so a fresh change fires again. "seeded" marks
-- that the first run recorded today's state without pushing it. Symbols and
-- dates only.
CREATE TABLE IF NOT EXISTS scan_notified (
  key TEXT PRIMARY KEY NOT NULL,
  as_of TEXT NOT NULL,
  fired_at TEXT NOT NULL
);

-- scout_broken_notified (0009) is no longer written; it is kept so the
-- previous Worker version can still run after a rollback.
