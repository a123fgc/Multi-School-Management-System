ALTER TABLE student_fees
  ADD COLUMN academic_session_id uuid,
  ADD COLUMN class_id uuid REFERENCES classes(id) ON DELETE SET NULL;

UPDATE student_fees sf
SET academic_session_id = fs.academic_session_id,
    class_id = COALESCE(
      fs.class_id,
      (
        SELECT e.class_id
        FROM enrollments e
        WHERE e.student_id = sf.student_id
          AND e.academic_session_id = fs.academic_session_id
        ORDER BY e.id
        LIMIT 1
      )
    )
FROM fee_structures fs
WHERE fs.id = sf.fee_structure_id;

ALTER TABLE student_fees
  ALTER COLUMN academic_session_id SET NOT NULL,
  ADD CONSTRAINT student_fees_academic_session_fk
    FOREIGN KEY (academic_session_id) REFERENCES academic_sessions(id) ON DELETE RESTRICT;

CREATE INDEX student_fees_session_class_due_idx
  ON student_fees (academic_session_id, class_id, due_date);

CREATE INDEX student_fees_structure_idx
  ON student_fees (fee_structure_id);

UPDATE school_settings
SET value = CASE
      WHEN value ? 'manageFees' THEN value
      ELSE value || '{"manageFees": false}'::jsonb
    END,
    updated_at = now()
WHERE key = 'principal_permissions';
