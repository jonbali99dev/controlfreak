CREATE TABLE IF NOT EXISTS inbox_requests (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  payload TEXT NOT NULL CHECK (json_valid(payload) AND length(CAST(payload AS BLOB)) <= 16384),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
