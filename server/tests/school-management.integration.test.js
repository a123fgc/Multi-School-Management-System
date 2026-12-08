import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createDatabasePool } from '../src/config/database.js';
import { ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { adminPool } from '../src/database/platformPool.js';
import { runMigrations, tenantMigrationsDirectory } from '../src/database/migrationRunner.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('creates isolated school users and academic records in separate tenant databases', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const schoolCodes = [`phase06-a-${suffix}`, `phase06-b-${suffix}`];
  const databaseNames = [];
  const pools = [];
  const service = new SchoolManagementService({ bcryptRounds: 4 });
  const actor = {
    user: { id: 'platform-admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };

  t.after(async () => {
    const cleanupErrors = [];
    for (const pool of pools) {
      try {
        await pool.end();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    for (const databaseName of databaseNames) {
      try {
        await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await adminPool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'School management integration cleanup failed.');
    }
  });

  for (const schoolCode of schoolCodes) {
    const provisioned = await ensureTenantDatabase(schoolCode);
    databaseNames.push(provisioned.databaseName);
    const pool = createDatabasePool(provisioned.databaseName);
    pools.push(pool);
    const migrationResult = await runMigrations(pool, {
      directory: tenantMigrationsDirectory,
      scope: provisioned.databaseName,
    });
    assert.ok(migrationResult.applied.length + migrationResult.upToDate >= 19);
  }

  const createdSchools = [];
  for (let index = 0; index < pools.length; index += 1) {
    const pool = pools[index];
    const label = index === 0 ? 'A' : 'B';
    const session = await service.createAcademicSession(pool, {
      name: `2026-2027 ${label}`,
      startDate: '2026-08-01',
      endDate: '2027-07-31',
      isCurrent: true,
    }, actor);
    const classRecord = await service.createClass(pool, {
      academicSessionId: session.id,
      name: `Grade 1 ${label}`,
      description: null,
    }, actor);
    const section = await service.createSection(pool, {
      classId: classRecord.id,
      name: 'A',
      capacity: 5,
    }, actor);
    const subject = await service.createSubject(pool, {
      name: `Mathematics ${label}`,
      subjectCode: `MATH-${label}`,
      description: null,
    }, actor);
    const teacher = await service.createTeacher(pool, {
      email: 'shared-teacher@example.test',
      fullName: `Teacher ${label}`,
      password: 'integration-password-2026',
    }, actor);
    await service.createTeacherSubject(pool, {
      teacherId: teacher.id,
      subjectId: subject.id,
      classId: classRecord.id,
      sectionId: section.id,
    }, actor);
    const timetableEntry = await service.createTimetableEntry(pool, {
      academicSessionId: session.id,
      classId: classRecord.id,
      sectionId: section.id,
      subjectId: subject.id,
      teacherId: teacher.id,
      dayOfWeek: 1,
      startsAt: '09:00',
      endsAt: '09:45',
      room: 'Room 1',
    }, actor);
    await assert.rejects(
      service.createTimetableEntry(pool, {
        academicSessionId: session.id,
        classId: classRecord.id,
        sectionId: section.id,
        subjectId: subject.id,
        teacherId: teacher.id,
        dayOfWeek: 1,
        startsAt: '09:30',
        endsAt: '10:00',
        room: 'Room 1',
      }, actor),
      (error) => error.code === 'TIMETABLE_SECTION_CONFLICT',
    );
    await assert.rejects(
      service.deleteTeacherSubject(pool, (await service.listTeacherSubjects(pool))[0].id, actor),
      (error) => error.code === 'TEACHER_SUBJECT_IN_USE',
    );
    const student = await service.createStudent(pool, {
      email: 'shared-student@example.test',
      fullName: `Student ${label}`,
      password: 'integration-password-2026',
      classId: classRecord.id,
      sectionId: section.id,
    }, actor);
    createdSchools.push({ session, classRecord, section, subject, teacher, student, timetableEntry });
  }

  assert.notEqual(createdSchools[0].session.id, createdSchools[1].session.id);
  assert.equal(createdSchools[0].teacher.employeeId, createdSchools[1].teacher.employeeId);
  assert.equal(createdSchools[0].student.admissionNumber, createdSchools[1].student.admissionNumber);

  const [schoolAStudents, schoolBStudents, schoolATeachers, schoolBTeachers] = await Promise.all([
    service.listUsers(pools[0], 'student', { page: 1, pageSize: 20, status: 'all' }),
    service.listUsers(pools[1], 'student', { page: 1, pageSize: 20, status: 'all' }),
    service.listUsers(pools[0], 'teacher', { page: 1, pageSize: 20, status: 'all' }),
    service.listUsers(pools[1], 'teacher', { page: 1, pageSize: 20, status: 'all' }),
  ]);
  assert.deepEqual(schoolAStudents.items.map((student) => student.fullName), ['Student A']);
  assert.deepEqual(schoolBStudents.items.map((student) => student.fullName), ['Student B']);
  assert.deepEqual(schoolATeachers.items.map((teacher) => teacher.fullName), ['Teacher A']);
  assert.deepEqual(schoolBTeachers.items.map((teacher) => teacher.fullName), ['Teacher B']);
  assert.equal((await service.listTimetableEntries(pools[0], {})).length, 1);
  assert.equal((await service.listTimetableEntries(pools[1], {})).length, 1);
});
