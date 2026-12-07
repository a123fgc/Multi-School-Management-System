import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { ensureDatabase, ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { createDatabasePool } from '../src/config/database.js';
import { adminPool } from '../src/database/platformPool.js';
import {
  platformMigrationsDirectory,
  runMigrations,
  tenantMigrationsDirectory,
} from '../src/database/migrationRunner.js';
import { SuperAdminRepository } from '../src/modules/super-admin/super-admin.repository.js';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('creates admins, assigns schools, enforces capacity, and deletes a school database', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const platformDatabaseName = `sms_school_phase04_platform_${suffix}`;
  const schoolCode = `phase04-${suffix}`;
  const schoolDatabaseName = `sms_school_${schoolCode}`;
  const secondSchoolCode = `phase04-second-${suffix}`;
  const secondDatabaseName = `sms_school_${secondSchoolCode}`;
  const platformDatabasePool = createDatabasePool(platformDatabaseName);
  const evictedDatabases = [];
  const repository = new SuperAdminRepository({
    platformDatabasePool,
    administrationPool: adminPool,
    tenantPools: {
      async evictPool(databaseName) {
        evictedDatabases.push(databaseName);
        return true;
      },
    },
  });

  const service = new SuperAdminService({ repository, bcryptRounds: 4 });

  t.after(async () => {
    const cleanupErrors = [];
    try {
      await platformDatabasePool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    for (const databaseName of [schoolDatabaseName, secondDatabaseName, platformDatabaseName]) {
      try {
        await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Super Admin integration cleanup failed.');
    }
  });

  await ensureDatabase(platformDatabaseName);
  await runMigrations(platformDatabasePool, {
    directory: platformMigrationsDirectory,
    scope: platformDatabaseName,
  });
  const actorResult = await platformDatabasePool.query(
    `INSERT INTO platform_users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'super_admin') RETURNING id`,
    [`super-admin-${suffix}@example.test`, 'not-used', 'Phase 04 Tester'],
  );
  const actor = {
    user: { id: actorResult.rows[0].id, role: 'super_admin' },
    ipAddress: '127.0.0.1',
  };

  await service.updateSettings(1, actor);
  const admin = await service.createAdmin({
    email: `admin-${suffix}@example.test`,
    fullName: 'Phase 04 Admin',
    password: 'phase-four-test-password',
  }, actor);
  assert.equal(admin.isActive, true);

  const tenantDatabase = await ensureTenantDatabase(schoolCode);
  assert.equal(tenantDatabase.created, true);
  const schoolResult = await platformDatabasePool.query(
    `INSERT INTO schools (name, school_code, database_name, email)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    ['Phase 04 Test School', schoolCode, schoolDatabaseName, `school-${suffix}@example.test`],
  );
  const schoolId = schoolResult.rows[0].id;

  const assignment = await repository.createAssignment(
    { schoolId, adminId: admin.id },
    { actorId: actor.user.id, ipAddress: actor.ipAddress },
  );
  assert.equal(assignment.school_id, schoolId);
  await assert.rejects(
    platformDatabasePool.query(
      `INSERT INTO schools (name, school_code, database_name)
       VALUES ($1, $2, $3)`,
      ['Limit Test School', secondSchoolCode, secondDatabaseName],
    ),
    (error) => error.constraint === 'schools_maximum_count',
  );

  await service.setAdminActive(admin.id, false, actor);
  assert.equal((await service.getAdmin(admin.id)).isActive, false);
  await service.setAdminActive(admin.id, true, actor);
  await repository.setSchoolActive(schoolId, false, {
    actorId: actor.user.id,
    ipAddress: actor.ipAddress,
  });
  await repository.setSchoolActive(schoolId, true, {
    actorId: actor.user.id,
    ipAddress: actor.ipAddress,
  });

  const deletedSchool = await service.deleteSchool(schoolId, schoolCode, actor);
  assert.equal(deletedSchool.id, schoolId);
  assert.deepEqual(evictedDatabases, [schoolDatabaseName]);
  const database = await adminPool.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [schoolDatabaseName],
  );
  assert.equal(database.rowCount, 0);

  const deletionAudit = await platformDatabasePool.query(
    `SELECT action, resource_id, details
     FROM platform_audit_logs
     WHERE action = 'school.deleted' AND resource_id = $1`,
    [schoolId],
  );
  assert.equal(deletionAudit.rows[0].details.schoolCode, schoolCode);

  await service.deleteAdmin(admin.id, admin.email, actor);
  assert.equal(await service.getAdmin(admin.id).catch(() => null), null);
});

test('creates two schools with independent migrated tenant databases', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const platformDatabaseName = `sms_school_phase05_platform_${suffix}`;
  const platformDatabasePool = createDatabasePool(platformDatabaseName);
  const schoolDatabaseNames = [];
  const repository = new SuperAdminRepository({
    platformDatabasePool,
    administrationPool: adminPool,
    tenantPools: { async evictPool() { return true; } },
  });
  const service = new SuperAdminService({ repository, bcryptRounds: 4 });

  t.after(async () => {
    const cleanupErrors = [];
    try {
      await platformDatabasePool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    for (const databaseName of schoolDatabaseNames) {
      try {
        await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await adminPool.query(`DROP DATABASE IF EXISTS "${platformDatabaseName}" WITH (FORCE)`);
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Phase 05 integration cleanup failed.');
    }
  });

  await ensureDatabase(platformDatabaseName);
  await runMigrations(platformDatabasePool, {
    directory: platformMigrationsDirectory,
    scope: platformDatabaseName,
  });
  const actorResult = await platformDatabasePool.query(
    `INSERT INTO platform_users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'super_admin') RETURNING id`,
    [`super-admin-${suffix}@example.test`, 'not-used', 'Phase 05 Tester'],
  );
  const actor = {
    user: { id: actorResult.rows[0].id, role: 'super_admin' },
    ipAddress: '127.0.0.1',
  };
  const admin = await service.createAdmin({
    email: `admin-${suffix}@example.test`,
    fullName: 'Phase 05 Admin',
    password: 'phase-five-test-password',
  }, actor);
  const schoolA = await service.createSchool({ name: 'School A', adminId: admin.id }, actor);
  schoolDatabaseNames.push(`sms_school_${schoolA.schoolCode.toLowerCase()}`);
  const schoolB = await service.createSchool({ name: 'School B', adminId: admin.id }, actor);
  schoolDatabaseNames.push(`sms_school_${schoolB.schoolCode.toLowerCase()}`);

  assert.notEqual(schoolA.schoolCode, schoolB.schoolCode);
  assert.equal(schoolA.adminId, admin.id);
  assert.equal(schoolB.adminId, admin.id);
  const records = await platformDatabasePool.query(
    `SELECT database_name FROM schools
     WHERE id = ANY($1::uuid[])`,
    [[schoolA.id, schoolB.id]],
  );
  assert.equal(records.rowCount, 2);
  assert.notEqual(records.rows[0].database_name, records.rows[1].database_name);

  const tenantPools = schoolDatabaseNames.map((databaseName) => createDatabasePool(databaseName));
  try {
    for (const tenantPool of tenantPools) {
      const tables = await tenantPool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
        [['_migrations', 'users', 'school_settings']],
      );
      assert.equal(tables.rowCount, 3);
    }
    await tenantPools[0].query(
      'INSERT INTO school_settings (key, value) VALUES ($1, $2::jsonb)',
      ['phase05_isolation_check', JSON.stringify({ school: schoolA.schoolCode })],
    );
    const isolated = await tenantPools[1].query(
      'SELECT value FROM school_settings WHERE key = $1',
      ['phase05_isolation_check'],
    );
    assert.equal(isolated.rowCount, 0);
  } finally {
    await Promise.all(tenantPools.map((tenantPool) => tenantPool.end()));
  }
});
