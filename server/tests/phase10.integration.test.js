import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createDatabasePool } from '../src/config/database.js';
import { ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { adminPool } from '../src/database/platformPool.js';
import { runMigrations, tenantMigrationsDirectory } from '../src/database/migrationRunner.js';
import { Phase10Service } from '../src/modules/phase10/phase10.service.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('announcement audience and per-user notifications stay within intended recipients', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const { databaseName } = await ensureTenantDatabase(`phase10-${suffix}`);
  const pool = createDatabasePool(databaseName);
  const actor = {
    user: { id: 'platform-admin-id', role: 'admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };
  const phase10 = new Phase10Service();
  const management = new SchoolManagementService({ bcryptRounds: 4 });

  t.after(async () => {
    const cleanupErrors = [];
    try {
      await pool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      await adminPool.end();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(cleanupErrors, 'Phase 10 integration cleanup failed.');
    }
  });

  const migrations = await runMigrations(pool, {
    directory: tenantMigrationsDirectory,
    scope: databaseName,
  });
  assert.ok(migrations.applied.length + migrations.upToDate >= 22);

  const principal = await management.createPrincipal(pool, {
    email: `phase10-principal-${suffix}@example.test`,
    fullName: 'Phase 10 Principal',
    password: 'integration-password-2026',
  }, actor);
  const teacher = await management.createTeacher(pool, {
    email: `phase10-teacher-${suffix}@example.test`,
    fullName: 'Phase 10 Teacher',
    password: 'integration-password-2026',
  }, actor);
  const session = await management.createAcademicSession(pool, {
    name: `Phase 10 ${suffix}`,
    startDate: '2026-08-01',
    endDate: '2027-07-31',
    isCurrent: true,
  }, actor);
  const classRecord = await management.createClass(pool, {
    academicSessionId: session.id,
    name: 'Grade 7',
    description: null,
  }, actor);
  const section = await management.createSection(pool, {
    classId: classRecord.id,
    name: 'A',
    capacity: 10,
  }, actor);
  const student = await management.createStudent(pool, {
    email: `phase10-student-${suffix}@example.test`,
    fullName: 'Phase 10 Student',
    password: 'integration-password-2026',
    classId: classRecord.id,
    sectionId: section.id,
  }, actor);
  const reportOptions = await phase10.reportOptions(pool);
  assert.ok(reportOptions.sessions.some((item) => item.id === session.id));
  assert.ok(reportOptions.classes.some((item) => item.id === classRecord.id));
  const overview = await phase10.overview(pool, actor.user);
  assert.equal(overview.activeStudents, 1);
  assert.equal(overview.currentClasses, 1);
  assert.equal(overview.pendingFees.outstanding, '0.00');
  const classReport = await phase10.classReport(pool, { sessionId: session.id });
  assert.equal(classReport.find((item) => item.classId === classRecord.id).activeStudents, 1);
  assert.deepEqual(await phase10.attendanceReport(pool, {
    fromDate: '2026-01-01',
    toDate: '2026-12-31',
    sessionId: session.id,
  }), []);
  assert.deepEqual(await phase10.academicReport(pool, { sessionId: session.id }), []);
  assert.deepEqual(await phase10.pendingFeesReport(pool, { sessionId: session.id }), []);
  const updatedSettings = await phase10.updateSchoolSettings(pool, {
    contactEmail: null,
    contactPhone: null,
    address: null,
    website: null,
    timezone: 'Asia/Karachi',
    currency: 'PKR',
    dateFormat: 'DD/MM/YYYY',
  }, actor);
  assert.equal(updatedSettings.currency, 'PKR');
  const auditResult = await phase10.listAuditLogs(pool, {
    page: 1,
    pageSize: 20,
    q: 'school.settings_updated',
  });
  assert.ok(auditResult.items.some((item) => item.action === 'school.settings_updated'));

  const announcement = await phase10.createAnnouncement(pool, {
    title: 'Student notice',
    body: 'This notice is for students.',
    audience: 'students',
  }, actor);
  const published = await phase10.publishAnnouncement(pool, announcement.id, actor);
  assert.equal(published.notificationCount, 1);

  const studentAnnouncements = await phase10.listAnnouncements(pool, {
    page: 1, pageSize: 20,
  }, { id: student.id, role: 'student' });
  const teacherAnnouncements = await phase10.listAnnouncements(pool, {
    page: 1, pageSize: 20,
  }, { id: teacher.id, role: 'teacher' });
  const principalAnnouncements = await phase10.listAnnouncements(pool, {
    page: 1, pageSize: 20,
  }, { id: principal.id, role: 'principal' });
  assert.deepEqual(studentAnnouncements.items.map((item) => item.id), [announcement.id]);
  assert.equal(teacherAnnouncements.items.length, 0);
  assert.equal(principalAnnouncements.items.length, 0);

  const studentNotifications = await phase10.listNotifications(pool, student.id, {
    page: 1, pageSize: 20, unreadOnly: 'false',
  });
  const teacherNotifications = await phase10.listNotifications(pool, teacher.id, {
    page: 1, pageSize: 20, unreadOnly: 'false',
  });
  assert.deepEqual(studentNotifications.items.map((item) => item.announcementId), [announcement.id]);
  assert.equal(teacherNotifications.items.length, 0);
  await assert.rejects(
    phase10.markNotificationRead(pool, studentNotifications.items[0].id, teacher.id, true),
    (error) => error.statusCode === 404,
  );
});
