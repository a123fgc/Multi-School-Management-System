CREATE TABLE school_admins (
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES platform_users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, admin_id)
);

CREATE INDEX school_admins_admin_id_idx
  ON school_admins (admin_id, school_id);
