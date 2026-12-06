import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { ensureDatabase, ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { createDatabasePool } from '../src/config/database.js';
import { adminPool } from '../src/database/platformPool.js';
import {
  platformMigrationsDirectory,
  runMigrations,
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
