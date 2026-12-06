CREATE TABLE homework (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL,
  section_id uuid NOT NULL,
  due_date date NOT NULL,
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (section_id, class_id)
    REFERENCES sections(id, class_id) ON DELETE CASCADE
);

CREATE INDEX homework_section_due_date_idx
  ON homework (section_id, due_date);

CREATE INDEX homework_teacher_created_idx
  ON homework (teacher_id, created_at DESC);
