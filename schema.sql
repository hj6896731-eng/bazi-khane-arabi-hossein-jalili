CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 creator TEXT NOT NULL DEFAULT '',
 grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
 url TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_games_grade_created ON games(grade,created_at DESC);

CREATE TABLE IF NOT EXISTS players (
 id TEXT PRIMARY KEY,
 display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 70),
 grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
 identity_type TEXT NOT NULL DEFAULT 'guest' CHECK (identity_type IN ('guest','registered')),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS guest_sessions (
 session_hash TEXT PRIMARY KEY,
 player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_player ON guest_sessions(player_id);
CREATE INDEX IF NOT EXISTS idx_guest_sessions_expiry ON guest_sessions(expires_at);
