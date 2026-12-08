import { z } from 'zod';

const uuid = z.string().uuid();
const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const fullName = z.string().trim().min(2).max(120);
const password = z.string()
  .min(12)
  .max(72)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Password must be no more than 72 UTF-8 bytes.',
  });
const date = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a valid calendar date.');
const optionalText = (max) => z.string().trim().max(max).nullable().optional();
const pagination = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
};

export const schoolParamsSchema = z.object({ schoolId: uuid }).strict();
export const userParamsSchema = z.object({ schoolId: uuid, userId: uuid }).strict();
export const academicSessionParamsSchema = z.object({
  schoolId: uuid,
  sessionId: uuid,
}).strict();
export const classParamsSchema = z.object({ schoolId: uuid, classId: uuid }).strict();
export const sectionParamsSchema = z.object({ schoolId: uuid, sectionId: uuid }).strict();
export const subjectParamsSchema = z.object({ schoolId: uuid, subjectId: uuid }).strict();
export const teacherSubjectParamsSchema = z.object({
  schoolId: uuid,
  assignmentId: uuid,
}).strict();
export const enrollmentParamsSchema = z.object({
  schoolId: uuid,
  enrollmentId: uuid,
}).strict();
export const timetableEntryParamsSchema = z.object({
  schoolId: uuid,
  timetableEntryId: uuid,
}).strict();

export const userListQuerySchema = z.object(pagination).strict();
export const academicListQuerySchema = z.object({
  ...pagination,
  sessionId: uuid.optional(),
  classId: uuid.optional(),
  sectionId: uuid.optional(),
}).strict();
export const enrollmentListQuerySchema = z.object({
  page: pagination.page,
  pageSize: pagination.pageSize,
  q: pagination.q,
  status: z.enum(['all', 'active', 'transferred', 'graduated', 'withdrawn']).default('all'),
  sessionId: uuid.optional(),
  classId: uuid.optional(),
  sectionId: uuid.optional(),
}).strict();

export const createPrincipalSchema = z.object({
  email,
  fullName,
  password,
  title: optionalText(80),
  phone: optionalText(32),
}).strict();

export const updatePrincipalSchema = z.object({
  email: email.optional(),
  fullName: fullName.optional(),
  title: optionalText(80),
  phone: optionalText(32),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one principal field must be provided.',
});

export const createTeacherSchema = z.object({
  email,
  fullName,
  password,
  phone: optionalText(32),
  qualification: optionalText(160),
  dateOfJoining: date.nullable().optional(),
}).strict();

export const updateTeacherSchema = z.object({
  email: email.optional(),
  fullName: fullName.optional(),
  phone: optionalText(32),
  qualification: optionalText(160),
  dateOfJoining: date.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one teacher field must be provided.',
});

export const createStudentSchema = z.object({
  email,
  fullName,
  password,
  dateOfBirth: date.nullable().optional(),
  guardianName: optionalText(120),
  guardianPhone: optionalText(32),
  address: optionalText(500),
  classId: uuid,
  sectionId: uuid,
}).strict();

export const updateStudentSchema = z.object({
  email: email.optional(),
  fullName: fullName.optional(),
  dateOfBirth: date.nullable().optional(),
  guardianName: optionalText(120),
  guardianPhone: optionalText(32),
  address: optionalText(500),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one student field must be provided.',
});

export const setActiveSchema = z.object({ isActive: z.boolean() }).strict();
export const idParamsSchema = z.object({ schoolId: uuid, id: uuid }).strict();
export const activeAcademicSessionSchema = z.object({ isCurrent: z.boolean() }).strict();

export const createAcademicSessionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  startDate: date,
  endDate: date,
  isCurrent: z.boolean().optional().default(false),
}).strict();
export const updateAcademicSessionSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  isCurrent: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one academic session field must be provided.',
});

export const createClassSchema = z.object({
  academicSessionId: uuid,
  name: z.string().trim().min(1).max(80),
  description: optionalText(500),
}).strict();
export const updateClassSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: optionalText(500),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one class field must be provided.',
});

export const createSectionSchema = z.object({
  classId: uuid,
  name: z.string().trim().min(1).max(80),
  capacity: z.number().int().min(1).nullable().optional(),
}).strict();
export const updateSectionSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  capacity: z.number().int().min(1).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one section field must be provided.',
});

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subjectCode: z.string().trim().min(1).max(32).transform((value) => value.toUpperCase()),
  description: optionalText(500),
}).strict();
export const updateSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  subjectCode: z.string().trim().min(1).max(32).transform((value) => value.toUpperCase()).optional(),
  description: optionalText(500),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one subject field must be provided.',
});

export const createTeacherSubjectSchema = z.object({
  teacherId: uuid,
  subjectId: uuid,
  classId: uuid,
  sectionId: uuid,
}).strict();

export const createEnrollmentSchema = z.object({
  studentId: uuid,
  classId: uuid,
  sectionId: uuid,
  academicSessionId: uuid.optional(),
}).strict();
export const updateEnrollmentSchema = z.object({
  classId: uuid.optional(),
  sectionId: uuid.optional(),
  status: z.enum(['active', 'transferred', 'graduated', 'withdrawn']).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one enrollment field must be provided.',
}).refine((value) => Boolean(value.classId) === Boolean(value.sectionId), {
  message: 'Class and section must be updated together.',
});

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, 'Use a valid HH:MM or HH:MM:SS time.');
const timeSeconds = (value) => {
  const [hours, minutes, seconds = '0'] = value.split(':');
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
};
export const createTimetableEntrySchema = z.object({
  academicSessionId: uuid,
  classId: uuid,
  sectionId: uuid,
  subjectId: uuid,
  teacherId: uuid,
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  startsAt: time,
  endsAt: time,
  room: optionalText(80),
}).strict().refine((value) => timeSeconds(value.startsAt) < timeSeconds(value.endsAt), {
  path: ['endsAt'],
  message: 'End time must be later than start time.',
});
export const updateTimetableEntrySchema = z.object({
  academicSessionId: uuid.optional(),
  classId: uuid.optional(),
  sectionId: uuid.optional(),
  subjectId: uuid.optional(),
  teacherId: uuid.optional(),
  dayOfWeek: z.coerce.number().int().min(1).max(7).optional(),
  startsAt: time.optional(),
  endsAt: time.optional(),
  room: optionalText(80),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one timetable field must be provided.',
}).refine((value) => Boolean(value.classId) === Boolean(value.sectionId), {
  message: 'Class and section must be updated together.',
}).refine((value) => !value.startsAt || !value.endsAt || timeSeconds(value.startsAt) < timeSeconds(value.endsAt), {
  path: ['endsAt'],
  message: 'End time must be later than start time.',
});

export const principalPermissionsSchema = z.object({
  manageTeachers: z.boolean().optional(),
  manageStudents: z.boolean().optional(),
  manageAcademics: z.boolean().optional(),
  manageEnrollments: z.boolean().optional(),
  manageFees: z.boolean().optional(),
  manageAnnouncements: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one principal permission must be provided.',
});
