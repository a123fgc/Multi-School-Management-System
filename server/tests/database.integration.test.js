import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { migrationPool, platformPool } from '../src/database/platformPool.js';
import { grantRuntimeAccess } from '../src/database/databaseProvisioner.js';
import { env } from '../src/config/env.js';
import {
  platformMigrationsDirectory,
  runMigrations,
} from '../src/database/migrationRunner.js';
import { createTenantSchemaFixture } from './tenantSchemaFixture.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('routes two school schemas independently and enables defense-in-depth RLS', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const schools = [`phase02_a_${suffix}`, `phase02_b_${suffix}`];
  const fixtures = [];

  t.after(async () => {
    const cleanupErrors = [];
    for (const fixture of fixtures) {
      try {
        await fixture.cleanup();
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
      await migrationPool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }

    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Database integration test cleanup failed.');
    }
  });

  const platformMigrations = await runMigrations(migrationPool, {
    directory: platformMigrationsDirectory,
    scope: env.database.database,
  });
  await grantRuntimeAccess(migrationPool);
  assert.ok(platformMigrations.applied.length + platformMigrations.upToDate >= 7);
  const platformTables = await platformPool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
  );
  const platformTableNames = new Set(platformTables.rows.map((row) => row.table_name));
  const migrationTable = await migrationPool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '_migrations'",
  );
  assert.equal(migrationTable.rowCount, 1);
  for (const tableName of [
    'platform_users',
    'schools',
    'school_admins',
    'platform_audit_logs',
    'platform_settings',
    'auth_identities',
    'auth_identity_refresh_tokens',
  ]) {
    assert.ok(platformTableNames.has(tableName), `Missing platform table: ${tableName}`);
  }

  for (const schoolCode of schools) {
    fixtures.push(await createTenantSchemaFixture(schoolCode));
  }

  const firstPool = fixtures[0].pool;
  const secondPool = fixtures[1].pool;
  const tableSets = await Promise.all([firstPool, secondPool].map(async (tenantPool) => {
    const result = await tenantPool.query(
      'SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()',
    );
    return new Set(result.rows.map((row) => row.table_name));
  }));
  for (const tableNames of tableSets) {
    for (const tableName of ['users', 'student_profiles', 'academic_sessions', 'school_settings', 'audit_logs']) {
      assert.ok(tableNames.has(tableName), `Missing tenant table: ${tableName}`);
    }
  }

  for (const fixture of fixtures) {
    const rlsResult = await fixture.pool.query(
      `SELECT c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class AS c
       JOIN pg_namespace AS n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema() AND c.relname = 'users'`,
    );
    assert.equal(rlsResult.rows[0].relrowsecurity, true);
    assert.equal(rlsResult.rows[0].relforcerowsecurity, true);
  }

  await firstPool.query(
    'INSERT INTO school_settings (key, value) VALUES ($1, $2::jsonb)',
    ['phase02_isolation_check', JSON.stringify({ schema: fixtures[0].schemaName })],
  );
  const secondDatabaseCheck = await secondPool.query(
    'SELECT value FROM school_settings WHERE key = $1',
    ['phase02_isolation_check'],
  );
  assert.equal(secondDatabaseCheck.rowCount, 0);
});
