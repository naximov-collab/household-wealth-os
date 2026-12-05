-- Capture the existing household envelope table so wrangler migrations own schema.
-- Already applied on the live D1 database; new environments get it via migrate.
CREATE TABLE IF NOT EXISTS household_blob (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_client_id TEXT,
  byte_length INTEGER NOT NULL
);
