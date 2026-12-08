import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import test from 'node:test';
import { AuthError } from '../src/utils/authError.js';
import { requirePrincipalPermission } from '../src/middleware/requirePrincipalPermission.js';
import {
  createTimetableEntrySchema,
  updateEnrollmentSchema,
} from '../src/modules/school-management/school-management.schema.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';

const actor = {
  user: { id: 'platform-admin-id', scope: 'platform' },
  ipAddress: '127.0.0.1',
};

test('school user creation hashes passwords and records platform actor as tenant-null', async () => {
  let created;
  const service = new SchoolManagementService({
    bcryptRounds: 4,
    repositoryFactory: () => ({
      async createTeacher(input, auditActor) {
        created = { input, auditActor };
        return { id: 'teacher-id' };
      },
    }),
  });

  const result = await service.createTeacher(
    {},
    { email: 'teacher@example.test', fullName: 'Test Teacher', password: 'a-strong-password' },
    actor,
  );

  assert.equal(result.id, 'teacher-id');
  assert.equal(created.input.password, undefined);
  assert.equal(await bcrypt.compare('a-strong-password', created.input.passwordHash), true);
  assert.equal(created.auditActor.userId, null);
  assert.equal(created.auditActor.ipAddress, actor.ipAddress);
});

test('database conflicts become explicit client errors', async () => {
  const service = new SchoolManagementService({
    repositoryFactory: () => ({
      async createEnrollment() {
        throw Object.assign(new Error('section is full'), { code: 'SECTION_CAPACITY_REACHED' });
      },
    }),
  });

  await assert.rejects(
    service.createEnrollment({}, {}, actor),
    (error) => error instanceof AuthError
      && error.statusCode === 409
      && error.code === 'SECTION_CAPACITY_REACHED',
  );
});

test('timetable validation normalizes weekday and rejects invalid periods', () => {
  const entry = {
    academicSessionId: '00000000-0000-4000-8000-000000000001',
    classId: '00000000-0000-4000-8000-000000000002',
    sectionId: '00000000-0000-4000-8000-000000000003',
    subjectId: '00000000-0000-4000-8000-000000000004',
    teacherId: '00000000-0000-4000-8000-000000000005',
    dayOfWeek: '3',
    startsAt: '09:00',
    endsAt: '10:00',
  };

  const valid = createTimetableEntrySchema.safeParse(entry);
  assert.equal(valid.success, true);
  assert.equal(valid.data.dayOfWeek, 3);
  assert.equal(createTimetableEntrySchema.safeParse({ ...entry, startsAt: '10:00', endsAt: '09:00' }).success, false);
  assert.equal(createTimetableEntrySchema.safeParse({ ...entry, startsAt: '25:00' }).success, false);
});

test('enrollment class and section must be changed together', () => {
  assert.equal(updateEnrollmentSchema.safeParse({ status: 'withdrawn' }).success, true);
  assert.equal(updateEnrollmentSchema.safeParse({ classId: '00000000-0000-4000-8000-000000000002' }).success, false);
});

test('principal permissions deny by default while assigned platform admins bypass them', async () => {
  const permissionMiddleware = requirePrincipalPermission('manageStudents', {
    async getPrincipalPermissions() {
      return { manageStudents: false };
    },
  });
  const invoke = (user) => new Promise((resolve, reject) => {
    permissionMiddleware({ user, tenantPool: {} }, {}, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  await assert.rejects(
    invoke({ role: 'principal' }),
    (error) => error instanceof AuthError && error.statusCode === 403,
  );
  await invoke({ role: 'admin' });
});
