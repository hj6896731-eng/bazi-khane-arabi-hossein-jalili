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
 last_seen_at INTEGER NOT NULL DEFAULT 0,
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

CREATE INDEX IF NOT EXISTS idx_players_grade_seen ON players(grade,last_seen_at DESC);
CREATE TABLE IF NOT EXISTS invitations (
 id TEXT PRIMARY KEY,
 from_player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 to_player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled','expired')),
 match_id TEXT,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 responded_at INTEGER,
 CHECK (from_player <> to_player)
);
CREATE INDEX IF NOT EXISTS idx_invitations_to_status ON invitations(to_player,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invitations_from_status ON invitations(from_player,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_pending_pair ON invitations(from_player,to_player) WHERE status='pending';
CREATE TABLE IF NOT EXISTS matches (
 id TEXT PRIMARY KEY,
 mode TEXT NOT NULL CHECK (mode IN ('friendly','league')),
 status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','completed','cancelled')),
 grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
 player_a TEXT NOT NULL REFERENCES players(id),
 player_b TEXT NOT NULL REFERENCES players(id),
 created_at INTEGER NOT NULL,
 started_at INTEGER,
 deadline_at INTEGER,
 finished_at INTEGER,
 CHECK (player_a <> player_b)
);
CREATE INDEX IF NOT EXISTS idx_matches_player_a ON matches(player_a,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_matches_player_b ON matches(player_b,status,created_at DESC);
