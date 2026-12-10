import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createTenantPool } from '../src/config/database.js';
import { migrationPool, platformPool } from '../src/database/platformPool.js';
import { grantRuntimeAccess } from '../src/database/databaseProvisioner.js';
import { platformMigrationsDirectory, runMigrations } from '../src/database/migrationRunner.js';
import { env } from '../src/config/env.js';
import { SuperAdminRepository } from '../src/modules/super-admin/super-admin.repository.js';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

async function createScenario(suffix, t) {
  await runMigrations(migrationPool, {
    directory: platformMigrationsDirectory,
    scope: env.database.database,
  });
  await grantRuntimeAccess(migrationPool);
  const platformUser = await platformPool.query(
    `INSERT INTO platform_users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'super_admin') RETURNING id`,
    [`super-admin-${suffix}@example.test`, 'not-used', 'Schema Integration Tester'],
  );
  const actor = {
    user: { id: platformUser.rows[0].id, role: 'super_admin' },
    ipAddress: '127.0.0.1',
  };
  const repository = new SuperAdminRepository();
  const service = new SuperAdminService({ repository, bcryptRounds: 4 });
  const createdSchoolIds = [];
  let adminId;

  t.after(async () => {
    const cleanupErrors = [];
    for (const schoolId of createdSchoolIds.reverse()) {
      try {
        const school = await repository.getSchoolForDeletion(schoolId);
        if (school) {
          await service.deleteSchool(schoolId, school.school_code, actor);
        }
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (adminId) {
      try {
        await service.deleteAdmin(adminId, `admin-${suffix}@example.test`, actor);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await platformPool.query('DELETE FROM platform_users WHERE id = $1', [platformUser.rows[0].id]);
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(cleanupErrors, 'Super Admin integration cleanup failed.');
    }
  });

  const admin = await service.createAdmin({
    email: `admin-${suffix}@example.test`,
    fullName: 'Schema Integration Admin',
    password: 'integration-password-2026',
  }, actor);
  adminId = admin.id;

  return {
    actor,
    admin,
    repository,
    service,
    createdSchoolIds,
  };
}

test('creates and deletes school schemas through Super Admin lifecycle operations', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const { actor, admin, repository, service, createdSchoolIds } = await createScenario(suffix, t);

  const school = await service.createSchool({ name: `Lifecycle ${suffix}`, adminId: admin.id }, actor);
  createdSchoolIds.push(school.id);
  assert.equal(school.adminId, admin.id);

  const record = await platformPool.query(
    'SELECT schema_name FROM schools WHERE id = $1',
    [school.id],
  );
  assert.equal(record.rowCount, 1);
  const schemaName = record.rows[0].schema_name;
  const schema = await migrationPool.query(
    'SELECT 1 FROM information_schema.schemata WHERE schema_name = $1',
    [schemaName],
  );
  assert.equal(schema.rowCount, 1);

  const deleted = await service.deleteSchool(school.id, school.schoolCode, actor);
  assert.equal(deleted.id, school.id);
  createdSchoolIds.pop();
  assert.equal(await repository.getSchoolForDeletion(school.id), null);
  const removedSchema = await migrationPool.query(
    'SELECT 1 FROM information_schema.schemata WHERE schema_name = $1',
    [schemaName],
  );
  assert.equal(removedSchema.rowCount, 0);
});

test('creates two independently migrated school schemas with RLS enabled', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const { actor, admin, service, createdSchoolIds } = await createScenario(suffix, t);
  const firstSchool = await service.createSchool({ name: `School A ${suffix}`, adminId: admin.id }, actor);
  createdSchoolIds.push(firstSchool.id);
  const secondSchool = await service.createSchool({ name: `School B ${suffix}`, adminId: admin.id }, actor);
  createdSchoolIds.push(secondSchool.id);

  const schools = await platformPool.query(
    'SELECT schema_name FROM schools WHERE id = ANY($1::uuid[])',
    [[firstSchool.id, secondSchool.id]],
  );
  assert.equal(schools.rowCount, 2);
  assert.notEqual(schools.rows[0].schema_name, schools.rows[1].schema_name);

  const tenantPools = schools.rows.map((row) => createTenantPool(row.schema_name));
  try {
    for (const tenantPool of tenantPools) {
      const tables = await tenantPool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = current_schema()
           AND table_name = ANY($1::text[])`,
        [['users', 'school_settings']],
      );
      assert.equal(tables.rowCount, 2);
      const rls = await tenantPool.query(
        `SELECT relrowsecurity, relforcerowsecurity
         FROM pg_class
         WHERE oid = 'users'::regclass`,
      );
      assert.equal(rls.rows[0].relrowsecurity, true);
      assert.equal(rls.rows[0].relforcerowsecurity, true);
    }

    await tenantPools[0].query(
      'INSERT INTO school_settings (key, value) VALUES ($1, $2::jsonb)',
      ['integration_isolation_check', JSON.stringify({ school: firstSchool.schoolCode })],
    );
    const isolated = await tenantPools[1].query(
      'SELECT value FROM school_settings WHERE key = $1',
      ['integration_isolation_check'],
    );
    assert.equal(isolated.rowCount, 0);
  } finally {
    await Promise.all(tenantPools.map((tenantPool) => tenantPool.end()));
  }
});
