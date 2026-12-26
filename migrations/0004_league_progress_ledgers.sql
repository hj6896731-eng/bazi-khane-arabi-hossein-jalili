-- 0004: durable XP, wallet, and league-points ledgers.
-- Compatible with the already-applied 0002_guest_identity + 0003_friendly_invitations
-- schema. Do NOT run the conflicting 0002_league_core.sql migration.

PRAGMA foreign_keys = ON;

-- Capture both players' level inputs and league ratings when a league match starts.
-- XP/level and league points are separate systems.
CREATE TABLE IF NOT EXISTS league_match_snapshots (
  match_id TEXT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  player_a_xp INTEGER NOT NULL CHECK (player_a_xp >= 0),
  player_b_xp INTEGER NOT NULL CHECK (player_b_xp >= 0),
  player_a_league_points INTEGER NOT NULL DEFAULT 0,
  player_b_league_points INTEGER NOT NULL DEFAULT 0,
  captured_at INTEGER NOT NULL
);

-- Exactly one final result per match. A unique match_id is the first idempotency guard.
CREATE TABLE IF NOT EXISTS league_match_results (
  match_id TEXT PRIMARY KEY REFERENCES matches(id),
  player_a_score INTEGER NOT NULL CHECK (player_a_score BETWEEN 0 AND 15),
  player_b_score INTEGER NOT NULL CHECK (player_b_score BETWEEN 0 AND 15),
  outcome TEXT NOT NULL CHECK (outcome IN ('a_win','b_win','draw')),
  winner_player_id TEXT REFERENCES players(id),
  finalized_at INTEGER NOT NULL,
  CHECK (
    (outcome = 'a_win' AND winner_player_id IS NOT NULL)
    OR (outcome = 'b_win' AND winner_player_id IS NOT NULL)
    OR (outcome = 'draw' AND winner_player_id IS NULL)
  )
);

-- Append-only XP ledger. A loss/draw creates no XP transaction.
CREATE TABLE IF NOT EXISTS xp_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  match_id TEXT NOT NULL REFERENCES matches(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_xp_transactions_player
  ON xp_transactions(player_id, created_at DESC);

-- Append-only shared wallet ledger. Match rewards and challenge rewards can
-- coexist here, while friendly matches must never write to it.
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  reason TEXT NOT NULL,
  match_id TEXT REFERENCES matches(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_player
  ON wallet_transactions(player_id, created_at DESC);

-- League rating is independent from XP/level and wallet balance.
CREATE TABLE IF NOT EXISTS league_point_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  reason TEXT NOT NULL,
  match_id TEXT NOT NULL REFERENCES matches(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_league_points_player
  ON league_point_transactions(player_id, created_at DESC);
