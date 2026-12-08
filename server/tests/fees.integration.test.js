import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createDatabasePool } from '../src/config/database.js';
import { ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { adminPool } from '../src/database/platformPool.js';
import { runMigrations, tenantMigrationsDirectory } from '../src/database/migrationRunner.js';
import { FeesService } from '../src/modules/fees/fees.service.js';
import { SchoolManagementService } from '../src/modules/school-management/school-management.service.js';

const enabled = process.env.SMS_RUN_DATABASE_INTEGRATION_TESTS === '1';

test('fee generation, partial/full payments, history and balances are consistent', { skip: !enabled }, async (t) => {
  const suffix = randomBytes(4).toString('hex');
  const { databaseName } = await ensureTenantDatabase(`phase09-${suffix}`);
  const pool = createDatabasePool(databaseName);
  const actor = {
    user: { id: 'platform-admin-id', role: 'admin', scope: 'platform' },
    ipAddress: '127.0.0.1',
  };
  const fees = new FeesService();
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
      throw new AggregateError(cleanupErrors, 'Fee integration cleanup failed.');
    }
  });

  const migrations = await runMigrations(pool, {
    directory: tenantMigrationsDirectory,
    scope: databaseName,
  });
  assert.ok(migrations.applied.length + migrations.upToDate >= 21);

  const session = await management.createAcademicSession(pool, {
    name: `Fees ${suffix}`,
    startDate: '2026-08-01',
    endDate: '2027-07-31',
    isCurrent: true,
  }, actor);
  const classRecord = await management.createClass(pool, {
    academicSessionId: session.id,
    name: 'Grade 5',
    description: null,
  }, actor);
  const feeOptions = await fees.options(pool);
  assert.ok(feeOptions.sessions.some((item) => item.id === session.id));
  assert.ok(feeOptions.classes.some((item) => item.id === classRecord.id));
  const section = await management.createSection(pool, {
    classId: classRecord.id,
    name: 'A',
    capacity: 10,
  }, actor);
  const students = [];
  for (let index = 1; index <= 2; index += 1) {
    students.push(await management.createStudent(pool, {
      email: `fee-student-${index}-${suffix}@example.test`,
      fullName: `Fee Student ${index}`,
      password: 'integration-password-2026',
      classId: classRecord.id,
      sectionId: section.id,
    }, actor));
  }

  const classStructure = await fees.createStructure(pool, {
    academicSessionId: session.id,
    classId: classRecord.id,
    name: 'Tuition',
    amount: '100.00',
    dueDate: '2026-12-31',
  }, actor);
  const individual = await fees.generateForStudent(pool, {
    feeStructureId: classStructure.id,
    studentId: students[0].id,
  }, actor);
  assert.equal(individual.created, true);
  assert.equal(individual.amountDue, '100.00');
  assert.equal((await fees.generateForStudent(pool, {
    feeStructureId: classStructure.id,
    studentId: students[0].id,
  }, actor)).created, false);

  assert.deepEqual(
    await fees.generateForClass(pool, { feeStructureId: classStructure.id, classId: classRecord.id }, actor),
    { feeStructureId: classStructure.id, classId: classRecord.id, createdCount: 1 },
  );
  const studentFees = await fees.listFees(pool, {
    page: 1, pageSize: 20, status: 'pending',
  });
  assert.equal(studentFees.total, 2);
  const secondStudentFee = studentFees.items.find((fee) => fee.studentId === students[1].id);
  assert.ok(secondStudentFee);

  const firstPartial = await fees.recordPayment(pool, individual.id, {
    amount: '40.00', paymentMethod: 'cash',
  }, actor);
  assert.equal(firstPartial.fee.status, 'partial');
  assert.equal(firstPartial.fee.outstanding, '60.00');
  const completed = await fees.recordPayment(pool, individual.id, {
    amount: '60.00', paymentMethod: 'bank_transfer', transactionReference: `ref-${suffix}`,
  }, actor);
  assert.equal(completed.fee.status, 'paid');
  assert.equal(completed.fee.outstanding, '0.00');
  const fullPayment = await fees.recordPayment(pool, secondStudentFee.id, {
    amount: '100.00', paymentMethod: 'card',
  }, actor);
  assert.equal(fullPayment.fee.status, 'paid');
  assert.equal(fullPayment.fee.outstanding, '0.00');
  assert.equal((await fees.paymentHistory(pool, individual.id)).length, 2);
  await assert.rejects(
    fees.recordPayment(pool, individual.id, { amount: '0.01', paymentMethod: 'cash' }, actor),
    (error) => error.code === 'PAYMENT_EXCEEDS_BALANCE' && error.statusCode === 400,
  );

  const schoolWideStructure = await fees.createStructure(pool, {
    academicSessionId: session.id,
    name: 'Activity fee',
    amount: '25.00',
  }, actor);
  assert.equal((await fees.generateBulk(pool, {
    feeStructureId: schoolWideStructure.id,
  }, actor)).createdCount, 2);
  assert.equal((await fees.generateBulk(pool, {
    feeStructureId: schoolWideStructure.id,
  }, actor)).createdCount, 0);

  const report = await fees.report(pool, {});
  assert.equal(report.totalCount, 4);
  assert.equal(report.amountDue, '250.00');
  assert.equal(report.amountPaid, '200.00');
  assert.equal(report.outstanding, '50.00');
  assert.equal(report.byStatus.paid.count, 2);
  assert.equal(report.byStatus.partial.count, 0);
  assert.equal(report.byStatus.pending.count, 2);
});
