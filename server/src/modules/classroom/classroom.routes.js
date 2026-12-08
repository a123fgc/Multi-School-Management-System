import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantResolver } from '../../middleware/tenantResolver.js';
import { validate } from '../../middleware/validate.js';
import {
  attendanceListSchema,
  attendanceSheetQuerySchema,
  attendanceSheetSchema,
  examInputSchema,
  examListSchema,
  examParamsSchema,
  examUpdateSchema,
  homeworkInputSchema,
  homeworkListSchema,
  homeworkParamsSchema,
  homeworkUpdateSchema,
  marksSheetQuerySchema,
  marksSheetSchema,
  resultsQuerySchema,
  schoolParamsSchema,
  studentListSchema,
  teacherAttendanceListSchema,
  teacherAttendanceSheetQuerySchema,
  teacherAttendanceSheetSchema,
} from './classroom.schema.js';
import { classroomController as controller } from './classroom.controller.js';

const router = Router();

function schoolScope(roles, paramsSchema = schoolParamsSchema) {
  return [
    authenticate,
    validate(paramsSchema, 'params'),
    authorize(...roles),
    tenantResolver,
  ];
}

const leadership = schoolScope(['admin', 'principal']);
const educators = schoolScope(['admin', 'principal', 'teacher']);
const homeworkReaders = schoolScope(['admin', 'principal', 'teacher', 'student']);
const examReaders = schoolScope(['admin', 'principal', 'teacher', 'student']);
const examManagers = schoolScope(['admin', 'principal', 'teacher']);
const resultManagers = schoolScope(['admin', 'principal']);
const studentsOnly = schoolScope(['student']);
const teachersOnly = schoolScope(['teacher']);
const attendanceSheet = schoolScope(['admin', 'principal', 'teacher']);
const homeworkParams = schoolScope(['admin', 'principal', 'teacher'], homeworkParamsSchema);
const examParams = schoolScope(['admin', 'principal', 'teacher'], examParamsSchema);

router.get('/schools/:schoolId/classroom/assignments', ...educators, controller.assignments);
router.get(
  '/schools/:schoolId/classroom/students',
  ...leadership,
  validate(studentListSchema, 'query'),
  controller.students,
);
router.get('/schools/:schoolId/classroom/dashboard', ...schoolScope(['admin', 'principal', 'teacher', 'student']), controller.dashboard);

router.get(
  '/schools/:schoolId/classroom/attendance',
  ...attendanceSheet,
  validate(attendanceListSchema, 'query'),
  controller.listAttendance,
);
router.get(
  '/schools/:schoolId/classroom/attendance/me',
  ...studentsOnly,
  validate(attendanceListSchema, 'query'),
  controller.listAttendance,
);
router.get(
  '/schools/:schoolId/classroom/attendance/sheet',
  ...attendanceSheet,
  validate(attendanceSheetQuerySchema, 'query'),
  controller.attendanceSheet,
);
router.put(
  '/schools/:schoolId/classroom/attendance/sheet',
  ...attendanceSheet,
  validate(attendanceSheetSchema),
  controller.saveAttendanceSheet,
);

router.get(
  '/schools/:schoolId/classroom/teacher-attendance',
  ...leadership,
  validate(teacherAttendanceListSchema, 'query'),
  controller.teacherAttendance,
);
router.get(
  '/schools/:schoolId/classroom/teacher-attendance/me',
  ...teachersOnly,
  validate(teacherAttendanceListSchema, 'query'),
  controller.teacherAttendanceMe,
);
router.get(
  '/schools/:schoolId/classroom/teacher-attendance/sheet',
  ...leadership,
  validate(teacherAttendanceSheetQuerySchema, 'query'),
  controller.teacherAttendanceSheet,
);
router.put(
  '/schools/:schoolId/classroom/teacher-attendance/sheet',
  ...leadership,
  validate(teacherAttendanceSheetSchema),
  controller.saveTeacherAttendanceSheet,
);

router.get(
  '/schools/:schoolId/classroom/homework',
  ...homeworkReaders,
  validate(homeworkListSchema, 'query'),
  controller.listHomework,
);
router.post(
  '/schools/:schoolId/classroom/homework',
  ...examManagers,
  validate(homeworkInputSchema.extend({
    teacherId: homeworkInputSchema.shape.subjectId.optional(),
  })),
  controller.createHomework,
);
router.patch(
  '/schools/:schoolId/classroom/homework/:homeworkId',
  ...homeworkParams,
  validate(homeworkUpdateSchema),
  controller.updateHomework,
);
router.delete(
  '/schools/:schoolId/classroom/homework/:homeworkId',
  ...homeworkParams,
  controller.deleteHomework,
);

router.get(
  '/schools/:schoolId/classroom/exams',
  ...examReaders,
  validate(examListSchema, 'query'),
  controller.listExams,
);
router.post(
  '/schools/:schoolId/classroom/exams',
  ...examManagers,
  validate(examInputSchema),
  controller.createExam,
);
router.patch(
  '/schools/:schoolId/classroom/exams/:examId',
  ...examParams,
  validate(examUpdateSchema),
  controller.updateExam,
);
router.delete(
  '/schools/:schoolId/classroom/exams/:examId',
  ...examParams,
  controller.deleteExam,
);
router.get(
  '/schools/:schoolId/classroom/marks/sheet',
  ...examManagers,
  validate(marksSheetQuerySchema, 'query'),
  controller.marksSheet,
);
router.put(
  '/schools/:schoolId/classroom/exams/:examId/marks',
  ...examParams,
  validate(marksSheetSchema),
  controller.saveMarksSheet,
);

router.get(
  '/schools/:schoolId/classroom/results/me',
  ...studentsOnly,
  validate(resultsQuerySchema, 'query'),
  controller.results,
);
router.get(
  '/schools/:schoolId/classroom/results',
  ...resultManagers,
  validate(resultsQuerySchema),
  controller.results,
);

export default router;
