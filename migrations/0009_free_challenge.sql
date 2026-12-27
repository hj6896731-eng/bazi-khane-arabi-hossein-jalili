-- 0009: server-backed free challenge, per-question mastery, records and rewards.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS challenge_runs (
 id TEXT PRIMARY KEY,
 player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
 lessons_json TEXT NOT NULL CHECK (json_valid(lessons_json)),
 section_filter TEXT NOT NULL CHECK (section_filter IN ('mixed','vocab_translation','grammar')),
 mode TEXT NOT NULL CHECK (mode IN ('main','review')),
 status TEXT NOT NULL CHECK (status IN ('active','completed','abandoned')),
 current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
 answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
 lesson_counts_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(lesson_counts_json)),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_challenge_runs_player ON challenge_runs(player_id,created_at DESC);

CREATE TABLE IF NOT EXISTS challenge_run_questions (
 run_id TEXT NOT NULL REFERENCES challenge_runs(id) ON DELETE CASCADE,
 question_no INTEGER NOT NULL CHECK (question_no > 0),
 question_id TEXT NOT NULL,
 lesson_no INTEGER NOT NULL CHECK (lesson_no BETWEEN 1 AND 17),
 section TEXT NOT NULL CHECK (section IN ('vocab_translation','grammar')),
 prompt TEXT NOT NULL,
 options_json TEXT NOT NULL CHECK (json_valid(options_json)),
 correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 5),
 answer_index INTEGER,
 is_correct INTEGER CHECK (is_correct IN (0,1)),
 answered_at INTEGER,
 PRIMARY KEY (run_id,question_no),
 UNIQUE (run_id,question_id)
);
CREATE INDEX IF NOT EXISTS idx_challenge_run_questions_pending ON challenge_run_questions(run_id,answered_at,question_no);

CREATE TABLE IF NOT EXISTS challenge_question_mastery (
 player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 question_id TEXT NOT NULL,
 correct_runs INTEGER NOT NULL DEFAULT 0 CHECK (correct_runs BETWEEN 0 AND 5),
 last_run_id TEXT,
 is_mastered INTEGER NOT NULL DEFAULT 0 CHECK (is_mastered IN (0,1)),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY (player_id,question_id)
);
CREATE INDEX IF NOT EXISTS idx_challenge_mastery_player ON challenge_question_mastery(player_id,is_mastered);

CREATE TABLE IF NOT EXISTS challenge_records (
 player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 scope_key TEXT NOT NULL,
 best_record INTEGER NOT NULL DEFAULT 0 CHECK (best_record >= 0),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY (player_id,scope_key),
 CHECK (scope_key='global' OR scope_key GLOB 'lesson:[1-9]*')
);
CREATE INDEX IF NOT EXISTS idx_challenge_records_player ON challenge_records(player_id,scope_key);
