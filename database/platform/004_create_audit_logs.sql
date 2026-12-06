CREATE TABLE platform_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES platform_users(id) ON DELETE SET NULL,
  school_id uuid REFERENCES schools(id) ON DELETE SET NULL,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX platform_audit_logs_created_at_idx
  ON platform_audit_logs (created_at DESC);

CREATE INDEX platform_audit_logs_actor_created_idx
  ON platform_audit_logs (actor_id, created_at DESC);

CREATE INDEX platform_audit_logs_school_created_idx
  ON platform_audit_logs (school_id, created_at DESC);
