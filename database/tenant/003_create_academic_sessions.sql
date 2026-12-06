CREATE TABLE academic_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_sessions_date_range CHECK (end_date > start_date)
);

CREATE UNIQUE INDEX academic_sessions_one_current_idx
  ON academic_sessions (is_current)
  WHERE is_current;
