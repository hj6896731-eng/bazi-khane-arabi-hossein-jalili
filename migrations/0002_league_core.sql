-- Migration 0002: shared player and league data foundation.
-- Apply this migration to the Cloudflare D1 database after schema.sql.
-- No reward amounts, XP rules, or ranking points are hard-coded here.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 70),
  identity_type TEXT NOT NULL DEFAULT 'guest' CHECK (identity_type IN ('guest','registered')),
  grade TEXT CHECK (grade IN ('7','8','9')),
  class_label TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (identity_type = 'guest' OR grade IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  session_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_guest_sessions_player
  ON guest_sessions(player_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_players_grade_class
  ON players(grade, class_label, display_name);

CREATE TABLE IF NOT EXISTS league_matches (
  id TEXT PRIMARY KEY,
  player_a_id TEXT NOT NULL REFERENCES players(id),
  player_b_id TEXT NOT NULL REFERENCES players(id),
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress','completed','cancelled')),
  series_count INTEGER NOT NULL DEFAULT 5 CHECK (series_count = 5),
  questions_per_series INTEGER NOT NULL DEFAULT 3 CHECK (questions_per_series = 3),
  score_a INTEGER,
  score_b INTEGER,
  winner_player_id TEXT REFERENCES players(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT,
  CHECK (player_a_id <> player_b_id),
  CHECK (score_a IS NULL OR score_a BETWEEN 0 AND 15),
  CHECK (score_b IS NULL OR score_b BETWEEN 0 AND 15),
  CHECK (
    (status = 'completed' AND score_a IS NOT NULL AND score_b IS NOT NULL AND completed_at IS NOT NULL)
    OR status <> 'completed'
  ),
  CHECK (winner_player_id IS NULL OR winner_player_id IN (player_a_id, player_b_id))
);

CREATE INDEX IF NOT EXISTS idx_league_matches_player_a
  ON league_matches(player_a_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_league_matches_player_b
  ON league_matches(player_b_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_league_matches_status
  ON league_matches(status, created_at DESC);

CREATE TABLE IF NOT EXISTS league_match_answers (
  match_id TEXT NOT NULL REFERENCES league_matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id),
  series_no INTEGER NOT NULL CHECK (series_no BETWEEN 1 AND 5),
  question_no INTEGER NOT NULL CHECK (question_no BETWEEN 1 AND 3),
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0,1)),
  timed_out INTEGER NOT NULL DEFAULT 0 CHECK (timed_out IN (0,1)),
  answered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (match_id, player_id, series_no, question_no)
);

CREATE INDEX IF NOT EXISTS idx_match_answers_player
  ON league_match_answers(player_id, answered_at DESC);

-- Wallet and XP are append-only ledgers. A balance is calculated by SUM(amount).
-- The server must validate every write; the browser must never submit a balance.
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  reason TEXT NOT NULL,
  match_id TEXT REFERENCES league_matches(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_wallet_player_created
  ON wallet_transactions(player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS xp_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  reason TEXT NOT NULL,
  match_id TEXT REFERENCES league_matches(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_xp_player_created
  ON xp_transactions(player_id, created_at DESC);
