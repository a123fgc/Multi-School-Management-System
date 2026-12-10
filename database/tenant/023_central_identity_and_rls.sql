CREATE OR REPLACE FUNCTION public.sync_tenant_auth_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  school_id uuid;
  tenant_schema text := TG_TABLE_SCHEMA;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.auth_identities WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  SELECT s.id INTO school_id
  FROM public.schools AS s
  WHERE s.schema_name = tenant_schema;

  IF school_id IS NULL THEN
    RAISE EXCEPTION 'No platform school is registered for tenant schema %', tenant_schema;
  END IF;

  INSERT INTO public.auth_identities
    (id, email, password_hash, full_name, role, scope, school_id, schema_name, is_active)
  VALUES
    (NEW.id, NEW.email, NEW.password_hash, NEW.full_name, NEW.role, 'school', school_id, tenant_schema, NEW.is_active)
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    scope = EXCLUDED.scope,
    school_id = EXCLUDED.school_id,
    schema_name = EXCLUDED.schema_name,
    is_active = EXCLUDED.is_active,
    updated_at = now();
  RETURN NEW;
END
$$;

CREATE TRIGGER users_sync_auth_identity
AFTER INSERT OR UPDATE OF email, password_hash, full_name, role, is_active OR DELETE
ON users
FOR EACH ROW EXECUTE FUNCTION public.sync_tenant_auth_identity();

INSERT INTO public.auth_identities
  (id, email, password_hash, full_name, role, scope, school_id, schema_name, is_active)
SELECT u.id, u.email, u.password_hash, u.full_name, u.role, 'school', s.id, current_schema(), u.is_active
FROM users AS u
CROSS JOIN public.schools AS s
WHERE s.schema_name = current_schema();

DO $$
DECLARE
  tenant_table record;
  tenant_schema text := current_schema();
BEGIN
  IF tenant_schema !~ '^tenant_[a-z0-9_]{1,56}$' THEN
    RAISE EXCEPTION 'Refusing to apply tenant RLS outside a tenant schema: %', tenant_schema;
  END IF;

  FOR tenant_table IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = tenant_schema AND tablename <> '_migrations'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', tenant_schema, tenant_table.tablename);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', tenant_schema, tenant_table.tablename);
    EXECUTE format(
      'CREATE POLICY tenant_schema_isolation ON %I.%I USING (current_schema() = current_setting(''app.tenant_schema'', true)) WITH CHECK (current_schema() = current_setting(''app.tenant_schema'', true))',
      tenant_schema,
      tenant_table.tablename
    );
  END LOOP;
END
$$;
