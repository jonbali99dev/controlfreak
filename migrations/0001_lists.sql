CREATE TABLE workspace (id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL DEFAULT 0);
INSERT INTO workspace(id,revision) VALUES (1,0);
CREATE TABLE projects (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0), position INTEGER NOT NULL CHECK(position>=0), archived_at TEXT, data TEXT NOT NULL CHECK(json_valid(data)));
CREATE TABLE lists (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('todo','shopping')), parent_id TEXT REFERENCES lists(id) DEFERRABLE INITIALLY DEFERRED, project_id TEXT REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED, revision INTEGER NOT NULL CHECK(revision>0), position INTEGER NOT NULL CHECK(position>=0), archived_at TEXT, data TEXT NOT NULL CHECK(json_valid(data)), CHECK(parent_id IS NULL OR parent_id<>id));
CREATE INDEX lists_parent ON lists(parent_id, archived_at);
CREATE INDEX lists_project ON lists(project_id,position);
CREATE TABLE items (id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES lists(id) DEFERRABLE INITIALLY DEFERRED, due_date TEXT, completed INTEGER NOT NULL CHECK(completed IN (0,1)), revision INTEGER NOT NULL CHECK(revision>0), position INTEGER NOT NULL CHECK(position>=0), archived_at TEXT, data TEXT NOT NULL CHECK(json_valid(data)));
CREATE INDEX items_list ON items(list_id,position);
CREATE INDEX items_due ON items(archived_at,completed,due_date);
CREATE TABLE chats (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED, revision INTEGER NOT NULL CHECK(revision>0), position INTEGER NOT NULL CHECK(position>=0), archived_at TEXT, data TEXT NOT NULL CHECK(json_valid(data)));
CREATE INDEX chats_project ON chats(project_id,position);
CREATE TABLE batch_history (actor_id TEXT NOT NULL, request_id TEXT NOT NULL, fingerprint TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)), before_state TEXT NOT NULL CHECK(json_valid(before_state)), after_state TEXT NOT NULL CHECK(json_valid(after_state)), created_at TEXT NOT NULL, PRIMARY KEY(actor_id,request_id));
-- A failing guard aborts the entire D1 batch after a stale workspace CAS.
CREATE TABLE mutation_guard (value INTEGER NOT NULL CHECK(value=1));
