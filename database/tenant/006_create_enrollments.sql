CREATE TABLE enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL,
  section_id uuid NOT NULL,
  enrolled_at date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'transferred', 'graduated', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, academic_session_id),
  FOREIGN KEY (class_id, academic_session_id)
    REFERENCES classes(id, academic_session_id) ON DELETE CASCADE,
  FOREIGN KEY (section_id, class_id)
    REFERENCES sections(id, class_id) ON DELETE CASCADE
);

CREATE INDEX enrollments_class_section_idx
  ON enrollments (class_id, section_id, status);

CREATE INDEX enrollments_student_idx
  ON enrollments (student_id, academic_session_id);
