CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 creator TEXT NOT NULL DEFAULT '',
 grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
 url TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_games_grade_created ON games(grade,created_at DESC);
