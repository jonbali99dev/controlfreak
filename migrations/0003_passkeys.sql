CREATE TABLE auth_owner (id INTEGER PRIMARY KEY CHECK(id=1), auth_version INTEGER NOT NULL DEFAULT 0, bootstrap_hash TEXT, bootstrap_expires INTEGER NOT NULL DEFAULT 0, recovery_hash TEXT);
INSERT INTO auth_owner(id) VALUES (1);
CREATE TABLE auth_credentials (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL CHECK(counter>=0), transports TEXT NOT NULL DEFAULT '[]', device_type TEXT NOT NULL, backed_up INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE auth_challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('bootstrap','recovery','login')), authorization_hash TEXT, auth_version INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX auth_challenges_expiry ON auth_challenges(expires_at);
CREATE TABLE auth_sessions (token_hash TEXT PRIMARY KEY, auth_version INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
CREATE TABLE auth_rate (bucket TEXT PRIMARY KEY, minute INTEGER NOT NULL, attempts INTEGER NOT NULL);
CREATE INDEX auth_rate_minute ON auth_rate(minute);
