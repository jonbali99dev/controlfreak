CREATE TABLE notes (id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>0), position INTEGER NOT NULL CHECK(position>=0), archived_at TEXT, data TEXT NOT NULL CHECK(json_valid(data)));
CREATE INDEX notes_position ON notes(archived_at,position);
