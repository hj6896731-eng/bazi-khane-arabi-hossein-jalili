-- 0005: server-authoritative league matchmaking and answer records.
-- Uses a short-lived per-grade D1 lock to serialize queue pairing.
-- No question content is seeded here; answers must be validated against a server-side question bank.

CREATE TABLE IF NOT EXISTS league_match_locks (
  grade TEXT PRIMARY KEY CHECK (grade IN ('7','8','9')),
  lock_token TEXT NOT NULL,
  locked_until INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS league_match_queue (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','matched','cancelled')),
  queued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  match_id TEXT REFERENCES matches(id)
);
CREATE INDEX IF NOT EXISTS idx_league_queue_grade_status_time
  ON league_match_queue(grade,status,queued_at);
CREATE INDEX IF NOT EXISTS idx_league_queue_expiry
  ON league_match_queue(status,expires_at);

CREATE TABLE IF NOT EXISTS league_match_answers (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id),
  question_no INTEGER NOT NULL CHECK (question_no BETWEEN 1 AND 15),
  question_id TEXT NOT NULL,
  answer_value TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0,1)),
  answered_at INTEGER NOT NULL,
  PRIMARY KEY (match_id,player_id,question_no)
);
CREATE INDEX IF NOT EXISTS idx_league_match_answers_player
  ON league_match_answers(player_id,answered_at DESC);
