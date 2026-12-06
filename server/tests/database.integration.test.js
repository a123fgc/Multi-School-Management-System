import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { adminPool, platformPool } from '../src/database/platformPool.js';
import {
  ensurePlatformDatabase,
  ensureTenantDatabase,
} from '../src/database/databaseProvisioner.js';
import {
  platformMigrationsDirectory,
  runMigrations,
  tenantMigrationsDirectory,
} from '../src/database/migrationRunner.js';
import { TenantPoolManager } from '../src/database/tenantPoolManager.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('provisions the platform and two isolated school databases', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const schools = [`phase02_a_${suffix}`, `phase02_b_${suffix}`];
  const databaseNames = schools.map((schoolCode) => `sms_school_${schoolCode}`);
  const pools = new TenantPoolManager({ maxPools: 2 });

  t.after(async () => {
    const cleanupErrors = [];
    try {
      await pools.close();
    } catch (error) {
      cleanupErrors.push(error);
    }

    for (const databaseName of databaseNames) {
      try {
        await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }

    try {
      await platformPool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      await adminPool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }

    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Database integration test cleanup failed.');
    }
  });

  const platformResult = await ensurePlatformDatabase();
  const platformMigrations = await runMigrations(platformPool, {
    directory: platformMigrationsDirectory,
    scope: platformResult.databaseName,
  });
  assert.ok(platformMigrations.applied.length + platformMigrations.upToDate >= 6);
  const platformTables = await platformPool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
  );
  const platformTableNames = new Set(platformTables.rows.map((row) => row.table_name));
  for (const tableName of [
    '_migrations',
    'platform_users',
    'schools',
    'school_admins',
    'platform_audit_logs',
    'platform_settings',
  ]) {
    assert.ok(platformTableNames.has(tableName), `Missing platform table: ${tableName}`);
  }

  for (const schoolCode of schools) {
    const result = await ensureTenantDatabase(schoolCode);
    assert.equal(result.created, true);
    const tenantPool = await pools.getPool(result.databaseName);
    const migrationResult = await runMigrations(tenantPool, {
      directory: tenantMigrationsDirectory,
      scope: result.databaseName,
    });
    assert.ok(migrationResult.applied.length + migrationResult.upToDate >= 17);
  }

  const firstPool = await pools.getPool(databaseNames[0]);
  const secondPool = await pools.getPool(databaseNames[1]);
  const tableSets = await Promise.all([firstPool, secondPool].map(async (tenantPool) => {
    const result = await tenantPool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    return new Set(result.rows.map((row) => row.table_name));
  }));
  for (const tableNames of tableSets) {
    for (const tableName of ['_migrations', 'users', 'student_profiles', 'academic_sessions', 'school_settings', 'audit_logs']) {
      assert.ok(tableNames.has(tableName), `Missing tenant table: ${tableName}`);
    }
  }

  await firstPool.query(
    'INSERT INTO school_settings (key, value) VALUES ($1, $2::jsonb)',
    ['phase02_isolation_check', JSON.stringify({ database: databaseNames[0] })],
  );
  const secondDatabaseCheck = await secondPool.query(
    'SELECT value FROM school_settings WHERE key = $1',
    ['phase02_isolation_check'],
  );
  assert.equal(secondDatabaseCheck.rowCount, 0);
});
