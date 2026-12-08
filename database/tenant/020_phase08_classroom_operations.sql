CREATE INDEX attendance_enrollment_date_idx
  ON attendance (enrollment_id, attendance_date DESC);

CREATE INDEX teacher_attendance_teacher_date_idx
  ON teacher_attendance (teacher_id, attendance_date DESC);

CREATE INDEX homework_class_section_due_idx
  ON homework (class_id, section_id, due_date);

CREATE INDEX exams_session_class_subject_date_idx
  ON exams (academic_session_id, class_id, subject_id, exam_date);

CREATE FUNCTION enforce_marks_maximum()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  exam_maximum numeric(8, 2);
BEGIN
  SELECT maximum_marks
  INTO exam_maximum
  FROM exams
  WHERE id = NEW.exam_id
  FOR SHARE;

  IF exam_maximum IS NULL OR NEW.marks_obtained > exam_maximum THEN
    RAISE EXCEPTION 'Marks cannot exceed the exam maximum.'
      USING ERRCODE = '23514', CONSTRAINT = 'marks_within_exam_maximum';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER marks_maximum_guard
  BEFORE INSERT OR UPDATE OF exam_id, marks_obtained
  ON marks
  FOR EACH ROW
  EXECUTE FUNCTION enforce_marks_maximum();

CREATE FUNCTION enforce_exam_maximum()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM marks
    WHERE exam_id = NEW.id
      AND marks_obtained > NEW.maximum_marks
  ) THEN
    RAISE EXCEPTION 'Maximum marks cannot be lower than marks already awarded.'
      USING ERRCODE = '23514', CONSTRAINT = 'exam_maximum_not_below_marks';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER exam_maximum_guard
  BEFORE UPDATE OF maximum_marks
  ON exams
  FOR EACH ROW
  WHEN (NEW.maximum_marks IS DISTINCT FROM OLD.maximum_marks)
  EXECUTE FUNCTION enforce_exam_maximum();
