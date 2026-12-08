import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a valid calendar date.');
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const optionalUuid = uuid.optional();

export const schoolParamsSchema = z.object({ schoolId: uuid }).strict();
export const attendanceListSchema = z.object({
  ...pagination,
  date: date.optional(),
  fromDate: date.optional(),
  toDate: date.optional(),
  classId: optionalUuid,
  sectionId: optionalUuid,
  studentId: optionalUuid,
  status: z.enum(['present', 'absent', 'late', 'excused']).optional(),
}).strict().refine((query) => !query.fromDate || !query.toDate || query.fromDate <= query.toDate, {
  message: 'fromDate must be on or before toDate.',
  path: ['fromDate'],
});
export const attendanceSheetQuerySchema = z.object({
  date,
  classId: uuid,
  sectionId: uuid,
}).strict();
export const attendanceSheetSchema = z.object({
  date,
  classId: uuid,
  sectionId: uuid,
  records: z.array(z.object({
    studentId: uuid,
    status: z.enum(['present', 'absent', 'late', 'excused']),
    remarks: z.string().trim().max(500).nullable().optional(),
  }).strict()).min(1).max(500)
    .refine((records) => new Set(records.map((record) => record.studentId)).size === records.length, {
      message: 'Each student can appear only once in an attendance sheet.',
    }),
}).strict();
export const teacherAttendanceListSchema = z.object({
  ...pagination,
  date: date.optional(),
  fromDate: date.optional(),
  toDate: date.optional(),
  teacherId: optionalUuid,
  status: z.enum(['present', 'absent', 'late', 'leave']).optional(),
}).strict();
export const teacherAttendanceSheetSchema = z.object({
  date,
  records: z.array(z.object({
    teacherId: uuid,
    status: z.enum(['present', 'absent', 'late', 'leave']),
    remarks: z.string().trim().max(500).nullable().optional(),
  }).strict()).min(1).max(500)
    .refine((records) => new Set(records.map((record) => record.teacherId)).size === records.length, {
      message: 'Each teacher can appear only once in an attendance sheet.',
    }),
}).strict();

export const homeworkListSchema = z.object({
  ...pagination,
  classId: optionalUuid,
  sectionId: optionalUuid,
  subjectId: optionalUuid,
  dueBefore: date.optional(),
  dueAfter: date.optional(),
}).strict();
export const homeworkParamsSchema = z.object({ schoolId: uuid, homeworkId: uuid }).strict();
export const homeworkInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  subjectId: uuid,
  classId: uuid,
  sectionId: uuid,
  dueDate: date,
  attachmentUrl: z.string().url().max(2048).nullable().optional(),
}).strict();
export const homeworkUpdateSchema = homeworkInputSchema.partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one homework field must be provided.',
  })
  .refine((value) => Boolean(value.classId) === Boolean(value.sectionId), {
    message: 'Class and section must be updated together.',
  });

export const examListSchema = z.object({
  ...pagination,
  sessionId: optionalUuid,
  classId: optionalUuid,
  subjectId: optionalUuid,
  fromDate: date.optional(),
  toDate: date.optional(),
}).strict();
export const examParamsSchema = z.object({ schoolId: uuid, examId: uuid }).strict();
export const examInputSchema = z.object({
  academicSessionId: uuid,
  classId: uuid,
  subjectId: uuid,
  name: z.string().trim().min(2).max(160),
  examDate: date,
  maximumMarks: z.coerce.number().positive().max(999999.99),
}).strict();
export const examUpdateSchema = examInputSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'At least one exam field must be provided.' },
);
export const marksSheetQuerySchema = z.object({ examId: uuid }).strict();
export const teacherAttendanceSheetQuerySchema = z.object({ date }).strict();
export const studentListSchema = z.object({
  ...pagination,
  q: z.string().trim().max(120).optional(),
  classId: optionalUuid,
  sectionId: optionalUuid,
}).strict();
export const marksSheetSchema = z.object({
  records: z.array(z.object({
    studentId: uuid,
    marksObtained: z.coerce.number().min(0).max(999999.99),
    remarks: z.string().trim().max(500).nullable().optional(),
  }).strict()).min(1).max(1000)
    .refine((records) => new Set(records.map((record) => record.studentId)).size === records.length, {
      message: 'Each student can appear only once in a marks sheet.',
    }),
}).strict();
export const resultsQuerySchema = z.object({
  studentId: optionalUuid,
  sessionId: optionalUuid,
  classId: optionalUuid,
  ...pagination,
}).strict();
