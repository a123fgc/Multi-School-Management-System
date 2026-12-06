CREATE TABLE schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  school_code text NOT NULL UNIQUE
    CHECK (school_code ~ '^[A-Za-z0-9]([A-Za-z0-9_-]{0,50}[A-Za-z0-9])?$'),
  database_name text NOT NULL UNIQUE,
  address text,
  phone text,
  email text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT schools_database_name_format
    CHECK (database_name ~ '^sms_school_[a-z0-9]([a-z0-9_-]{0,50}[a-z0-9])?$')
);

CREATE UNIQUE INDEX schools_school_code_lower_unique
  ON schools (lower(school_code));

CREATE INDEX schools_active_created_idx
  ON schools (is_active, created_at DESC);
