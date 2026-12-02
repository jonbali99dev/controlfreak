CREATE TABLE import_previews (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX import_previews_expiry ON import_previews(expires_at);
CREATE TABLE import_commits (preview_id TEXT PRIMARY KEY REFERENCES import_previews(id), owner_id TEXT NOT NULL, request_id TEXT NOT NULL, batch_id TEXT NOT NULL, UNIQUE(owner_id,batch_id), FOREIGN KEY(owner_id,request_id) REFERENCES batch_history(actor_id,request_id));
