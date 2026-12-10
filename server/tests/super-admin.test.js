import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import test from 'node:test';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.service.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import {
  createAdminSchema,
  createSchoolSchema,
  deleteSchoolSchema,
  updateSettingsSchema,
} from '../src/modules/super-admin/super-admin.schema.js';

const actor = {
  user: { id: '00000000-0000-4000-8000-000000000001', role: 'super_admin' },
  ipAddress: '127.0.0.1',
};
const school = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'North School',
  school_code: 'NORTH-01',
  schema_name: 'tenant_north_01_0123456789ab',
};

test('admin creation hashes the supplied password before persistence', async () => {
  let inserted;
  const service = new SuperAdminService({
    bcryptRounds: 4,
    repository: {
      async createAdmin(input) {
        inserted = input;
        return { id: 'admin-id', email: input.email, fullName: input.fullName };
      },
    },
  });

  const created = await service.createAdmin({
    email: 'admin@example.test',
    fullName: 'School Admin',
    password: 'a-strong-password',
  }, actor);

  assert.equal(await bcrypt.compare('a-strong-password', inserted.passwordHash), true);
  assert.equal('password' in created, false);
  assert.equal('passwordHash' in created, false);
});

test('admin deletion requires matching confirmation before repository mutation', async () => {
  let deleted = false;
  const service = new SuperAdminService({
    repository: {
      async getAdmin() {
        return { id: 'admin-id', email: 'admin@example.test' };
      },
      async deleteAdmin(_adminId, confirmationEmail) {
        if (confirmationEmail !== 'admin@example.test') {
          return { confirmationMismatch: true };
        }
        deleted = true;
        return true;
      },
    },
  });

  await assert.rejects(
    service.deleteAdmin('admin-id', 'other@example.test', actor),
    (error) => error.code === 'CONFIRMATION_MISMATCH',
  );
  assert.equal(deleted, false);
});

test('admin deletion rechecks confirmation while the account row is locked', async () => {
  const service = new SuperAdminService({
    repository: {
      async getAdmin() {
        return { id: 'admin-id', email: 'admin@example.test' };
      },
      async deleteAdmin() {
        return { confirmationMismatch: true };
      },
    },
  });

  await assert.rejects(
    service.deleteAdmin('admin-id', 'admin@example.test', actor),
    (error) => error.code === 'CONFIRMATION_MISMATCH' && error.statusCode === 409,
  );
});

test('school deletion deactivates, drops the tenant schema, then removes the platform record', async () => {
  const events = [];
  const service = new SuperAdminService({
    repository: {
      async withSchoolDeletionLock(_schoolId, operation) {
        return operation({ connection: true });
      },
      async getSchoolForDeletion() {
        return school;
      },
      async markSchoolForDeletion() {
        events.push('deactivate');
        return true;
      },
      async dropSchoolDatabase(databaseName, client) {
        assert.equal(databaseName, school.schema_name);
        assert.deepEqual(client, { connection: true });
        events.push('drop-schema');
      },
      async finalizeSchoolDeletion() {
        events.push('delete-platform-row');
        return true;
      },
    },
  });

  const result = await service.deleteSchool(school.id, school.school_code, actor);
  assert.deepEqual(events, ['deactivate', 'drop-schema', 'delete-platform-row']);
  assert.equal(result.schoolCode, school.school_code);
});

test('school deletion does not change anything when confirmation does not match', async () => {
  let marked = false;
  const service = new SuperAdminService({
    repository: {
      async withSchoolDeletionLock(_schoolId, operation) {
        return operation({});
      },
      async getSchoolForDeletion() {
        return school;
      },
      async markSchoolForDeletion() {
        marked = true;
      },
    },
  });

  await assert.rejects(
    service.deleteSchool(school.id, 'WRONG-CODE', actor),
    (error) => error.code === 'CONFIRMATION_MISMATCH',
  );
  assert.equal(marked, false);
});

test('school creation provisions a schema, migrates it, and registers the tenant before its principal', async () => {
  const events = [];
  let savedSchool;
  let principalHash;
  const tenantPool = {
    async connect() {
      return {
        async query() {
          return { rows: [{ role: 'migration_role' }] };
        },
        release() {},
      };
    },
    async end() {
      events.push('close-tenant-pool');
    },
  };
  const service = new SuperAdminService({
    bcryptRounds: 4,
    repository: {
      async schoolCodeExists() {
        return false;
      },
      async withTenantProvisioningLock(databaseName, operation) {
        events.push(`lock:${databaseName}`);
        const result = await operation({ administrationClient: true });
        events.push('unlock');
        return result;
      },
      async createInitialPrincipal(_pool, principal) {
        principalHash = principal.passwordHash;
        events.push('create-principal');
        return { id: 'principal-id', email: principal.email, fullName: principal.fullName, role: 'principal' };
      },
      async createSchool(input) {
        savedSchool = input;
        events.push('register-school');
        return { id: 'school-id', name: input.name, schoolCode: input.schoolCode, adminId: input.adminId };
      },
      async dropSchoolDatabase() {
        events.push('drop-database');
      },
    },
    ensureTenantDatabaseFn: async (schoolCode) => {
      events.push(`create-schema:${schoolCode}`);
      return { created: true };
    },
    createPool: () => tenantPool,
    runMigrationsFn: async (_pool, options) => {
      assert.equal(options.scope.startsWith('tenant_'), true);
      events.push('run-migrations');
    },
  });

  const result = await service.createSchool({
    name: 'North School',
    adminId: 'admin-id',
    principal: {
      email: 'principal@example.test',
      fullName: 'First Principal',
      password: 'a-strong-password',
    },
  }, actor);

  assert.match(result.schoolCode, /^NORTH-SCHOOL-[A-F0-9]{16}$/);
  assert.equal(savedSchool.adminId, 'admin-id');
  assert.equal(savedSchool.schemaName.startsWith('tenant_'), true);
  assert.equal(await bcrypt.compare('a-strong-password', principalHash), true);
  assert.equal(result.principal.role, 'principal');
  assert.equal('password' in result.principal, false);
  assert.deepEqual(events, [
    `lock:${savedSchool.schemaName}`,
    `create-schema:${result.schoolCode}`,
    'run-migrations',
    'register-school',
    'create-principal',
    'close-tenant-pool',
    'unlock',
  ]);
});

test('school creation drops a newly provisioned tenant schema when migrations fail', async () => {
  const events = [];
  const migrationError = new Error('migration failed');
  const tenantPool = {
    async end() {
      events.push('close-tenant-pool');
    },
  };
  const service = new SuperAdminService({
    bcryptRounds: 4,
    repository: {
      async schoolCodeExists() {
        return false;
      },
      async withTenantProvisioningLock(_databaseName, operation) {
        return operation({});
      },
      async createSchool() {
        assert.fail('School record should not be registered after a migration failure.');
      },
      async dropSchoolDatabase() {
        events.push('drop-schema');
      },
    },
    ensureTenantDatabaseFn: async () => ({ created: true }),
    createPool: () => tenantPool,
    runMigrationsFn: async () => {
      throw migrationError;
    },
  });

  await assert.rejects(
    service.createSchool({ name: 'Rollback School', adminId: 'admin-id' }, actor),
    (error) => error === migrationError,
  );
  assert.deepEqual(events, ['close-tenant-pool', 'drop-schema']);
});

test('school schema deletion failure leaves the school inactive and writes a failure audit', async () => {
  let finalized = false;
  const events = [];
  const service = new SuperAdminService({
    repository: {
      async withSchoolDeletionLock(_schoolId, operation) {
        return operation({});
      },
      async getSchoolForDeletion() {
        return school;
      },
      async markSchoolForDeletion() {
        events.push('deactivate');
        return true;
      },
      async dropSchoolDatabase() {
        throw Object.assign(new Error('database busy'), { code: '55006' });
      },
      async logSchoolDeletionFailure(_school, _actor, errorCode) {
        events.push(`audit:${errorCode}`);
      },
      async finalizeSchoolDeletion() {
        finalized = true;
      },
    },
  });

  await assert.rejects(
    service.deleteSchool(school.id, school.school_code, actor),
    (error) => error.code === 'SCHOOL_SCHEMA_DELETE_FAILED' && error.statusCode === 503,
  );
  assert.deepEqual(events, ['deactivate', 'audit:55006']);
  assert.equal(finalized, false);
});

test('platform request schemas reject weak passwords and invalid school limits', () => {
  assert.equal(createAdminSchema.safeParse({
    email: 'admin@example.test',
    fullName: 'School Admin',
    password: 'short',
  }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ maxSchools: 0 }).success, false);
  assert.equal(deleteSchoolSchema.safeParse({ confirmationCode: '' }).success, false);
  assert.equal(createSchoolSchema.safeParse({
    name: 'North School',
    adminId: actor.user.id,
    principal: {
      email: 'principal@example.test',
      fullName: 'First Principal',
      password: 'weak',
    },
  }).success, false);
  assert.equal(createSchoolSchema.safeParse({
    name: 'North School',
    adminId: actor.user.id,
  }).success, true);
});

test('platform database school-limit violations return a conflict response', () => {
  let statusCode;
  let payload;
  errorHandler(
    Object.assign(new Error('limit reached'), {
      code: '23514',
      constraint: 'schools_maximum_count',
    }),
    {},
    {
      headersSent: false,
      status(value) {
        statusCode = value;
        return this;
      },
      json(value) {
        payload = value;
      },
    },
    () => assert.fail('Unexpected error forwarding'),
  );
  assert.equal(statusCode, 409);
  assert.equal(payload.error, 'SCHOOL_LIMIT_REACHED');
});
