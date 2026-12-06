CREATE TABLE platform_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  max_schools integer NOT NULL DEFAULT 100 CHECK (max_schools > 0),
  updated_by uuid REFERENCES platform_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (id, max_schools)
VALUES (true, 100);

CREATE FUNCTION enforce_platform_school_limit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  configured_limit integer;
  existing_schools bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('school-management:platform:school-limit'));
  SELECT max_schools
  INTO configured_limit
  FROM platform_settings
  WHERE id = true
  FOR UPDATE;

  SELECT count(*)
  INTO existing_schools
  FROM schools;

  IF existing_schools >= configured_limit THEN
    RAISE EXCEPTION 'The platform school limit (%) has been reached.', configured_limit
      USING ERRCODE = 'check_violation', CONSTRAINT = 'schools_maximum_count';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER schools_enforce_platform_limit
BEFORE INSERT ON schools
FOR EACH ROW
EXECUTE FUNCTION enforce_platform_school_limit();
