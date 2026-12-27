-- 0008: freeze the exact question set and wording for every league match.
-- This prevents later teacher edits from changing an active match.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS league_match_questions (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  question_no INTEGER NOT NULL CHECK (question_no BETWEEN 1 AND 15),
  question_id TEXT NOT NULL,
  lesson_no INTEGER NOT NULL CHECK (lesson_no BETWEEN 1 AND 17),
  section TEXT NOT NULL CHECK (section IN ('vocab_translation','grammar')),
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL CHECK (json_valid(options_json)),
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 5),
  PRIMARY KEY (match_id, question_no),
  UNIQUE (match_id, question_id)
);
