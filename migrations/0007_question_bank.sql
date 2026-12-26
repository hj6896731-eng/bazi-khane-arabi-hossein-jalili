-- 0007: teacher-managed Arabic question bank.
-- Questions are stored independently by grade, lesson, and the two agreed sections.
-- Completion is a manual teacher decision; it is never inferred from question counts.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS question_bank (
  id TEXT PRIMARY KEY,
  grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
  lesson_no INTEGER NOT NULL CHECK (lesson_no BETWEEN 1 AND 17),
  section TEXT NOT NULL CHECK (section IN ('vocab_translation','grammar')),
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) BETWEEN 1 AND 1200),
  options_json TEXT NOT NULL CHECK (json_valid(options_json)),
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 5),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (
    (grade = '7' AND lesson_no BETWEEN 1 AND 17)
    OR (grade IN ('8','9') AND lesson_no BETWEEN 1 AND 10)
  )
);
CREATE INDEX IF NOT EXISTS idx_question_bank_scope
  ON question_bank(grade, lesson_no, section, created_at);

CREATE TABLE IF NOT EXISTS question_bank_lesson_status (
  grade TEXT NOT NULL CHECK (grade IN ('7','8','9')),
  lesson_no INTEGER NOT NULL CHECK (lesson_no BETWEEN 1 AND 17),
  section TEXT NOT NULL CHECK (section IN ('vocab_translation','grammar')),
  is_complete INTEGER NOT NULL DEFAULT 0 CHECK (is_complete IN (0,1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (grade, lesson_no, section),
  CHECK (
    (grade = '7' AND lesson_no BETWEEN 1 AND 17)
    OR (grade IN ('8','9') AND lesson_no BETWEEN 1 AND 10)
  )
);
