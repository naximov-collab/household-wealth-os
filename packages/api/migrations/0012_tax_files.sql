-- Tax tracker originals: receipts and statements, encrypted in the browser
-- with the household key before upload. id = SHA-256 of the original file.
CREATE TABLE IF NOT EXISTS tax_file_meta (
  id TEXT PRIMARY KEY,
  parts INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  added_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_file_parts (
  id TEXT NOT NULL,
  part INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (id, part)
);
