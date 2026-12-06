CREATE TABLE exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_session_id uuid NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  name text NOT NULL,
  exam_date date NOT NULL,
  maximum_marks numeric(8, 2) NOT NULL CHECK (maximum_marks > 0),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (class_id, academic_session_id)
    REFERENCES classes(id, academic_session_id) ON DELETE CASCADE
);

CREATE INDEX exams_class_date_idx ON exams (class_id, exam_date);

CREATE TABLE marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  marks_obtained numeric(8, 2) NOT NULL CHECK (marks_obtained >= 0),
  remarks text,
  entered_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id)
);

CREATE INDEX marks_student_exam_idx ON marks (student_id, exam_id);
