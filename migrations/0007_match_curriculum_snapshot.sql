-- 0007: freeze the cumulative lesson range when a league match is created.
-- The value is a snapshot so later teacher changes do not alter an in-progress match.
ALTER TABLE matches ADD COLUMN curriculum_through INTEGER NOT NULL DEFAULT 0
  CHECK (curriculum_through BETWEEN 0 AND 17);
