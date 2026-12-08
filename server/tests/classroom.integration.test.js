import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createDatabasePool } from '../src/config/database.js';
import { ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { adminPool } from '../src/database/platformPool.js';
import { runMigrations, tenantMigrationsDirectory } from '../src/database/migrationRunner.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';
import { ClassroomService } from '../src/modules/classroom/classroom.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('attendance, homework ownership and exam marks are restricted to assigned teachers', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const schoolCode = `phase08-${suffix}`;
  let pool;
  let databaseName;

  t.after(async () => {
    const cleanupErrors = [];
    if (pool) {
      try {
        await pool.end();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (databaseName) {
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
    if (cleanupErrors.length) {
      throw new AggregateError(cleanupErrors, 'Classroom integration cleanup failed.');
    }
  });

  const database = await ensureTenantDatabase(schoolCode);
  databaseName = database.databaseName;
  pool = createDatabasePool(databaseName);
  const migrationResult = await runMigrations(pool, {
    directory: tenantMigrationsDirectory,
    scope: databaseName,
  });
  assert.ok(migrationResult.applied.length + migrationResult.upToDate >= 20);

  const management = new SchoolManagementService({ bcryptRounds: 4 });
  const classroom = new ClassroomService();
  const platformActor = {
    user: { id: 'platform-admin-id', role: 'admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };
  const session = await management.createAcademicSession(pool, {
    name: `Phase 08 ${suffix}`,
    startDate: '2026-08-01',
    endDate: '2027-07-31',
    isCurrent: true,
  }, platformActor);
  const classRecord = await management.createClass(pool, {
    academicSessionId: session.id,
    name: 'Grade 7',
    description: null,
  }, platformActor);
  const section = await management.createSection(pool, {
    classId: classRecord.id,
    name: 'A',
    capacity: 30,
  }, platformActor);
  const subject = await management.createSubject(pool, {
    name: 'Science',
    subjectCode: `SCI-${suffix}`,
    description: null,
  }, platformActor);
  const assignedTeacher = await management.createTeacher(pool, {
    email: `assigned-${suffix}@example.test`,
    fullName: 'Assigned Teacher',
    password: 'integration-password-2026',
  }, platformActor);
  const otherTeacher = await management.createTeacher(pool, {
    email: `other-${suffix}@example.test`,
    fullName: 'Other Teacher',
    password: 'integration-password-2026',
  }, platformActor);
  const student = await management.createStudent(pool, {
    email: `student-${suffix}@example.test`,
    fullName: 'Test Student',
    password: 'integration-password-2026',
    classId: classRecord.id,
    sectionId: section.id,
  }, platformActor);
  await management.createTeacherSubject(pool, {
    teacherId: assignedTeacher.id,
    subjectId: subject.id,
    classId: classRecord.id,
    sectionId: section.id,
  }, platformActor);

  const actorFor = (teacher) => ({
    user: { id: teacher.id, role: 'teacher', scope: 'school' },
    ipAddress: '127.0.0.1',
  });
  const assignedActor = actorFor(assignedTeacher);
  const otherActor = actorFor(otherTeacher);
  const date = '2026-12-08';

  await assert.rejects(
    classroom.saveAttendanceSheet(pool, {
      date,
      classId: classRecord.id,
      sectionId: section.id,
      records: [{ studentId: student.id, status: 'present' }],
    }, otherActor),
    (error) => error.code === 'TEACHER_NOT_ASSIGNED' && error.statusCode === 403,
  );
  const attendance = await classroom.saveAttendanceSheet(pool, {
    date,
    classId: classRecord.id,
    sectionId: section.id,
    records: [{ studentId: student.id, status: 'late', remarks: 'Arrived late' }],
  }, assignedActor);
  assert.equal(attendance[0].status, 'late');

  const homework = await classroom.createHomework(pool, {
    title: 'Science reading',
    description: 'Read the assigned chapter.',
    subjectId: subject.id,
    classId: classRecord.id,
    sectionId: section.id,
    dueDate: date,
    teacherId: assignedTeacher.id,
  }, assignedActor);
  await assert.rejects(
    classroom.updateHomework(pool, homework.id, { title: 'Changed by another teacher' }, otherActor),
    (error) => error.code === 'HOMEWORK_NOT_OWNED' && error.statusCode === 403,
  );

  const exam = await classroom.createExam(pool, {
    academicSessionId: session.id,
    classId: classRecord.id,
    subjectId: subject.id,
    name: 'Science test',
    examDate: date,
    maximumMarks: 100,
  }, assignedActor);
  await assert.rejects(
    classroom.saveMarksSheet(pool, exam.id, [{ studentId: student.id, marksObtained: 101 }], assignedActor),
    (error) => error.code === 'MARKS_EXCEED_MAXIMUM' && error.statusCode === 400,
  );
  const markSheet = await classroom.saveMarksSheet(
    pool,
    exam.id,
    [{ studentId: student.id, marksObtained: 86, remarks: 'Good work' }],
    assignedActor,
  );
  assert.equal(markSheet.items[0].marksObtained, 86);

  await assert.rejects(
    classroom.getMarksSheet(pool, exam.id, otherActor),
    (error) => error.code === 'TEACHER_NOT_ASSIGNED' && error.statusCode === 403,
  );
  const results = await classroom.listResults(pool, { page: 1, pageSize: 20 }, {
    user: { id: student.id, role: 'student', scope: 'school' },
  });
  assert.equal(results.items[0].percentage, 86);
});
