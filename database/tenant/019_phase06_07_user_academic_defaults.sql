CREATE SEQUENCE student_admission_number_seq
  AS bigint
  MINVALUE 1
  START WITH 1;

CREATE SEQUENCE teacher_employee_id_seq
  AS bigint
  MINVALUE 1
  START WITH 1;

INSERT INTO school_settings (key, value)
VALUES (
  'principal_permissions',
  '{
    "manageTeachers": false,
    "manageStudents": false,
    "manageAcademics": false,
    "manageEnrollments": false
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;
