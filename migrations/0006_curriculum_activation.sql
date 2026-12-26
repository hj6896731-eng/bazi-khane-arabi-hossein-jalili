-- 0006: teacher-controlled cumulative curriculum activation.
-- A single activation cursor per grade and academic year; previous student records remain untouched.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS curriculum_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  academic_year TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO curriculum_settings(id, academic_year, updated_at)
VALUES (1, '1405-1406', CAST(strftime('%s','now') AS INTEGER));

CREATE TABLE IF NOT EXISTS curriculum_progress (
  grade TEXT PRIMARY KEY CHECK (grade IN ('7','8','9')),
  school_year TEXT NOT NULL,
  activated_through INTEGER NOT NULL DEFAULT 0 CHECK (activated_through BETWEEN 0 AND 17),
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO curriculum_progress(grade, school_year, activated_through, updated_at)
SELECT grade, academic_year, 0, updated_at
FROM curriculum_settings CROSS JOIN (
  SELECT '7' AS grade UNION ALL SELECT '8' UNION ALL SELECT '9'
);
