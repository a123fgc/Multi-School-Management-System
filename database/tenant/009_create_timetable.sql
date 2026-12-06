CREATE TABLE timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_session_id uuid NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL,
  section_id uuid NOT NULL,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  room text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  FOREIGN KEY (class_id, academic_session_id)
    REFERENCES classes(id, academic_session_id) ON DELETE CASCADE,
  FOREIGN KEY (section_id, class_id)
    REFERENCES sections(id, class_id) ON DELETE CASCADE
);

CREATE INDEX timetable_section_day_time_idx
  ON timetable_entries (section_id, day_of_week, starts_at);

CREATE INDEX timetable_teacher_day_time_idx
  ON timetable_entries (teacher_id, day_of_week, starts_at);
