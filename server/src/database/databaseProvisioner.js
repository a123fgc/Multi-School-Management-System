import { migrationPool } from './platformPool.js';
import { validateTenantSchemaName, tenantSchemaNameFromSchoolCode } from './tenantPoolManager.js';
import { env } from '../config/env.js';

function quoteSchemaName(schemaName) {
  return `"${schemaName.replace(/"/g, '""')}"`;
}

export async function grantRuntimeAccess(databasePool, schemaName = 'public') {
  const safeSchema = schemaName === 'public'
    ? 'public'
    : validateTenantSchemaName(schemaName);
  const schema = quoteSchemaName(safeSchema);
  const client = await databasePool.connect();
  try {
    if (safeSchema !== 'public') {
      await client.query(`
        DO $$
        DECLARE
          tenant_table record;
          tenant_schema text := current_schema();
        BEGIN
          IF tenant_schema <> '${safeSchema}' THEN
            RAISE EXCEPTION 'Tenant schema search_path mismatch: expected %, got %', '${safeSchema}', tenant_schema;
          END IF;
          FOR tenant_table IN
            SELECT tablename
            FROM pg_tables
            WHERE schemaname = tenant_schema AND tablename <> '_migrations'
          LOOP
            EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', tenant_schema, tenant_table.tablename);
            EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', tenant_schema, tenant_table.tablename);
            IF NOT EXISTS (
              SELECT 1 FROM pg_policies
              WHERE schemaname = tenant_schema
                AND tablename = tenant_table.tablename
                AND policyname = 'tenant_schema_isolation'
            ) THEN
              EXECUTE format(
                'CREATE POLICY tenant_schema_isolation ON %I.%I USING (current_schema() = current_setting(''app.tenant_schema'', true)) WITH CHECK (current_schema() = current_setting(''app.tenant_schema'', true))',
                tenant_schema,
                tenant_table.tablename
              );
            END IF;
          END LOOP;
        END
        $$
      `);
    }
    if (!env.runtimeDatabaseRole) {
      return;
    }
    const role = `"${env.runtimeDatabaseRole}"`;
    const ownerResult = await client.query('SELECT current_user AS role');
    const owner = `"${ownerResult.rows[0].role.replace(/"/g, '""')}"`;
    await client.query(`GRANT USAGE ON SCHEMA ${schema} TO ${role}`);

    if (safeSchema === 'public') {
      await client.query(`REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${role}`);
      await client.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${role}`);
      await client.query(
        `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA ${schema}
         REVOKE ALL ON TABLES FROM ${role}`,
      );
      await client.query(
        `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA ${schema}
         REVOKE ALL ON SEQUENCES FROM ${role}`,
      );
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
           public.platform_users,
           public.schools,
           public.school_admins,
           public.platform_audit_logs,
           public.platform_settings,
           public.auth_identity_refresh_tokens,
           public.auth_identity_password_reset_tokens
         TO ${role}`,
      );
      await client.query(`GRANT SELECT ON TABLE public.auth_identities TO ${role}`);
      await client.query(
        `GRANT UPDATE (password_hash, last_login_at, updated_at)
         ON TABLE public.auth_identities TO ${role}`,
      );
      return;
    }

    await client.query(`REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${role}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${role}`);
    await client.query(`REVOKE ALL ON TABLE ${schema}._migrations FROM ${role}`);
    await client.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${role}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`);
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA ${schema}
       GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`,
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA ${schema}
       GRANT USAGE, SELECT ON SEQUENCES TO ${role}`,
    );
  } finally {
    client.release();
  }
}

export async function ensureTenantSchema(schemaName, { administrationPool = migrationPool } = {}) {
  const safeName = validateTenantSchemaName(schemaName);
  const client = await administrationPool.connect();
  const lockKey = `school-management:schema:${safeName}`;
  let lockAcquired = false;

  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
    lockAcquired = true;

    const existing = await client.query(
      'SELECT 1 FROM pg_namespace WHERE nspname = $1',
      [safeName],
    );
    if (existing.rowCount > 0) {
      return { schemaName: safeName, created: false };
    }

    try {
      await client.query(`CREATE SCHEMA ${quoteSchemaName(safeName)}`);
      if (env.runtimeDatabaseRole) {
        await client.query(
          `GRANT USAGE ON SCHEMA ${quoteSchemaName(safeName)} TO "${env.runtimeDatabaseRole}"`,
        );
      }
      return { schemaName: safeName, created: true };
    } catch (error) {
      if (error.code === '42P06') {
        return { schemaName: safeName, created: false };
      }
      throw error;
    }
  } finally {
    try {
      if (lockAcquired) {
        await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]);
      }
    } finally {
      client.release();
    }
  }
}

export function ensurePlatformDatabase() {
  return migrationPool.query('SELECT 1').then(() => ({
    databaseName: env.database.database,
    created: false,
  }));
}

export async function ensureTenantDatabase(schoolCode) {
  const schemaName = tenantSchemaNameFromSchoolCode(schoolCode);
  const result = await ensureTenantSchema(schemaName);
  return { ...result, schemaName };
}
