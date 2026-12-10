import { createTenantMigrationPool, createTenantPool } from '../src/config/database.js';
import { ensureTenantSchema, grantRuntimeAccess } from '../src/database/databaseProvisioner.js';
import { migrationPool, platformPool } from '../src/database/platformPool.js';
import { env } from '../src/config/env.js';
import {
  platformMigrationsDirectory,
  runMigrations,
  tenantMigrationsDirectory,
} from '../src/database/migrationRunner.js';
import { tenantSchemaNameFromSchoolCode } from '../src/database/tenantPoolManager.js';

export async function createTenantSchemaFixture(schoolCode) {
  await runMigrations(migrationPool, {
    directory: platformMigrationsDirectory,
    scope: env.database.database,
  });
  await grantRuntimeAccess(migrationPool);

  const schemaName = tenantSchemaNameFromSchoolCode(schoolCode);
  const schoolResult = await platformPool.query(
    `INSERT INTO schools (name, school_code, schema_name)
     VALUES ($1, $2, $3) RETURNING id`,
    [`Integration ${schoolCode}`, schoolCode, schemaName],
  );
  const schoolId = schoolResult.rows[0].id;
  const cleanup = async (pool) => {
    const cleanupErrors = [];
    if (pool) {
      try {
        await pool.end();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await migrationPool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await platformPool.query('DELETE FROM schools WHERE id = $1', [schoolId]);
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(cleanupErrors, `Tenant schema fixture cleanup failed for ${schemaName}.`);
    }
  };

  try {
    await ensureTenantSchema(schemaName);
    const migrationPoolForTenant = createTenantMigrationPool(schemaName);
    let migrations;
    try {
      migrations = await runMigrations(migrationPoolForTenant, {
        directory: tenantMigrationsDirectory,
        scope: schemaName,
      });
      await grantRuntimeAccess(migrationPoolForTenant, schemaName);
    } finally {
      await migrationPoolForTenant.end();
    }
    const pool = createTenantPool(schemaName);
    return {
      schoolCode,
      schemaName,
      schoolId,
      pool,
      migrations,
      cleanup: () => cleanup(pool),
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
