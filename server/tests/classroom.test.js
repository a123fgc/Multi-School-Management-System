import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attendanceSheetSchema,
  examInputSchema,
  homeworkInputSchema,
  marksSheetSchema,
} from '../src/modules/classroom/classroom.schema.js';
import { ClassroomService } from '../src/modules/classroom/classroom.service.js';
import { AuthError } from '../src/utils/authError.js';

const ids = {
  session: '00000000-0000-4000-8000-000000000001',
  class: '00000000-0000-4000-8000-000000000002',
  section: '00000000-0000-4000-8000-000000000003',
  subject: '00000000-0000-4000-8000-000000000004',
  student: '00000000-0000-4000-8000-000000000005',
  teacher: '00000000-0000-4000-8000-000000000006',
};

test('attendance sheets reject duplicate students and invalid dates', () => {
  const record = { studentId: ids.student, status: 'present' };
  const valid = {
    date: '2026-12-08',
    classId: ids.class,
    sectionId: ids.section,
    records: [record],
  };
  assert.equal(attendanceSheetSchema.safeParse(valid).success, true);
  assert.equal(attendanceSheetSchema.safeParse({ ...valid, records: [record, record] }).success, false);
  assert.equal(attendanceSheetSchema.safeParse({ ...valid, date: '2026-02-30' }).success, false);
});

test('exam and marks validation require positive maximums and unique bounded marks records', () => {
  const exam = {
    academicSessionId: ids.session,
    classId: ids.class,
    subjectId: ids.subject,
    name: 'Midterm',
    examDate: '2026-12-08',
    maximumMarks: '100',
  };
  assert.equal(examInputSchema.safeParse(exam).success, true);
  assert.equal(examInputSchema.safeParse({ ...exam, maximumMarks: 0 }).success, false);
  assert.equal(marksSheetSchema.safeParse({
    records: [{ studentId: ids.student, marksObtained: '75' }],
  }).success, true);
  assert.equal(marksSheetSchema.safeParse({
    records: [
      { studentId: ids.student, marksObtained: 75 },
      { studentId: ids.student, marksObtained: 80 },
    ],
  }).success, false);
});

test('homework validation requires valid assigned resource identifiers and due date', () => {
  const homework = {
    title: 'Read chapter 1',
    subjectId: ids.subject,
    classId: ids.class,
    sectionId: ids.section,
    dueDate: '2026-12-12',
  };
  assert.equal(homeworkInputSchema.safeParse(homework).success, true);
  assert.equal(homeworkInputSchema.safeParse({ ...homework, dueDate: 'not-a-date' }).success, false);
});

test('classroom service returns forbidden when a teacher is not assigned', async () => {
  const service = new ClassroomService({
    repositoryFactory: () => ({
      async saveAttendanceSheet() {
        throw Object.assign(new Error('not assigned'), { code: 'TEACHER_NOT_ASSIGNED' });
      },
    }),
  });
  await assert.rejects(
    service.saveAttendanceSheet({}, {}, {
      user: { id: ids.teacher, role: 'teacher', scope: 'school' },
      ipAddress: '127.0.0.1',
    }),
    (error) => error instanceof AuthError && error.statusCode === 403 && error.code === 'TEACHER_NOT_ASSIGNED',
  );
});
