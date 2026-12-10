DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM schools) THEN
    RAISE EXCEPTION
      'Existing schools use separate databases. Export and migrate each tenant database before enabling schema-per-school mode.';
  END IF;
END
$$;

ALTER TABLE schools RENAME COLUMN database_name TO schema_name;
ALTER TABLE schools DROP CONSTRAINT schools_database_name_key;
ALTER TABLE schools DROP CONSTRAINT schools_database_name_format;
ALTER TABLE schools
  ADD CONSTRAINT schools_schema_name_format
  CHECK (schema_name ~ '^tenant_[a-z0-9_]{1,56}$');
ALTER TABLE schools
  ADD CONSTRAINT schools_schema_name_key UNIQUE (schema_name);

CREATE TABLE auth_identities (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin', 'admin', 'principal', 'teacher', 'student')),
  scope text NOT NULL CHECK (scope IN ('platform', 'school')),
  school_id uuid REFERENCES schools(id) ON DELETE CASCADE,
  schema_name text,
  is_active boolean NOT NULL,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_identities_scope_role_check CHECK (
    (scope = 'platform' AND role IN ('super_admin', 'admin') AND school_id IS NULL AND schema_name IS NULL)
    OR
    (scope = 'school' AND role IN ('principal', 'teacher', 'student') AND school_id IS NOT NULL AND schema_name IS NOT NULL)
  )
);

CREATE UNIQUE INDEX auth_identities_email_lower_unique
  ON auth_identities (lower(email));
CREATE INDEX auth_identities_school_role_active_idx
  ON auth_identities (school_id, role, is_active)
  WHERE scope = 'school';

CREATE FUNCTION sync_platform_auth_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.auth_identities WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO public.auth_identities
    (id, email, password_hash, full_name, role, scope, is_active, last_login_at)
  VALUES
    (NEW.id, NEW.email, NEW.password_hash, NEW.full_name, NEW.role, 'platform', NEW.is_active, NEW.last_login_at)
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    is_active = EXCLUDED.is_active,
    last_login_at = EXCLUDED.last_login_at,
    updated_at = now();
  RETURN NEW;
END
$$;

CREATE TRIGGER platform_users_sync_auth_identity
AFTER INSERT OR UPDATE OF email, password_hash, full_name, role, is_active, last_login_at OR DELETE
ON platform_users
FOR EACH ROW EXECUTE FUNCTION sync_platform_auth_identity();

INSERT INTO auth_identities (id, email, password_hash, full_name, role, scope, is_active, last_login_at)
SELECT id, email, password_hash, full_name, role, 'platform', is_active, last_login_at
FROM platform_users;

CREATE TABLE auth_identity_refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by_hash char(64),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_identity_refresh_tokens_active_user_idx
  ON auth_identity_refresh_tokens (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE auth_identity_password_reset_tokens (
  token_hash char(64) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_identity_password_reset_tokens_user_active_idx
  ON auth_identity_password_reset_tokens (user_id, expires_at)
  WHERE used_at IS NULL;
