CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY,
  auth_version INTEGER NOT NULL,
  client_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  write_minute INTEGER NOT NULL DEFAULT 0,
  write_attempts INTEGER NOT NULL DEFAULT 0
);
