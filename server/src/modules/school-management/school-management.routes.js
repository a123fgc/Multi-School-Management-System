import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requirePrincipalPermission } from '../../middleware/requirePrincipalPermission.js';
import { tenantResolver } from '../../middleware/tenantResolver.js';
import { validate } from '../../middleware/validate.js';
import {
  academicListQuerySchema,
  academicSessionParamsSchema,
  activeAcademicSessionSchema,
  classParamsSchema,
  createAcademicSessionSchema,
  createClassSchema,
  createEnrollmentSchema,
  createPrincipalSchema,
  createSectionSchema,
  createStudentSchema,
  createSubjectSchema,
  createTeacherSchema,
  createTeacherSubjectSchema,
  createTimetableEntrySchema,
  enrollmentListQuerySchema,
  enrollmentParamsSchema,
  principalPermissionsSchema,
  schoolParamsSchema,
  sectionParamsSchema,
  setActiveSchema,
  subjectParamsSchema,
  teacherSubjectParamsSchema,
  timetableEntryParamsSchema,
  updateAcademicSessionSchema,
  updateClassSchema,
  updateEnrollmentSchema,
  updatePrincipalSchema,
  updateSectionSchema,
  updateStudentSchema,
  updateSubjectSchema,
  updateTeacherSchema,
  updateTimetableEntrySchema,
  userListQuerySchema,
  userParamsSchema,
} from './school-management.schema.js';
import { schoolManagementController as controller } from './school-management.controller.js';

const router = Router();

function schoolScope(paramsSchema, roles, permission) {
  const middleware = [
    authenticate,
    validate(paramsSchema, 'params'),
    authorize(...roles),
    tenantResolver,
  ];
  if (permission) {
    middleware.push(requirePrincipalPermission(permission));
  }
  return middleware;
}

const schoolAdmins = schoolScope(schoolParamsSchema, ['admin']);
const principals = schoolScope(schoolParamsSchema, ['admin']);
const teachers = schoolScope(schoolParamsSchema, ['admin', 'principal'], 'manageTeachers');
const students = schoolScope(schoolParamsSchema, ['admin', 'principal'], 'manageStudents');
const academics = schoolScope(schoolParamsSchema, ['admin', 'principal'], 'manageAcademics');
const enrollments = schoolScope(schoolParamsSchema, ['admin', 'principal'], 'manageEnrollments');

const userParams = (roles, permission) => schoolScope(userParamsSchema, roles, permission);
const sessionParams = schoolScope(academicSessionParamsSchema, ['admin', 'principal'], 'manageAcademics');
const classParams = schoolScope(classParamsSchema, ['admin', 'principal'], 'manageAcademics');
const sectionParams = schoolScope(sectionParamsSchema, ['admin', 'principal'], 'manageAcademics');
const subjectParams = schoolScope(subjectParamsSchema, ['admin', 'principal'], 'manageAcademics');
const assignmentParams = schoolScope(teacherSubjectParamsSchema, ['admin', 'principal'], 'manageAcademics');
const enrollmentParams = schoolScope(enrollmentParamsSchema, ['admin', 'principal'], 'manageEnrollments');
const timetableParams = schoolScope(timetableEntryParamsSchema, ['admin', 'principal'], 'manageAcademics');

router.get('/schools/:schoolId/principals', ...principals, validate(userListQuerySchema, 'query'), controller.listPrincipals);
router.post('/schools/:schoolId/principals', ...schoolAdmins, validate(createPrincipalSchema), controller.createPrincipal);
router.get('/schools/:schoolId/principals/:userId', ...userParams(['admin']), controller.getPrincipal);
router.patch('/schools/:schoolId/principals/:userId', ...userParams(['admin']), validate(updatePrincipalSchema), controller.updatePrincipal);
router.patch('/schools/:schoolId/principals/:userId/status', ...userParams(['admin']), validate(setActiveSchema), controller.setPrincipalActive);
router.delete('/schools/:schoolId/principals/:userId', ...userParams(['admin']), controller.deletePrincipal);

router.get('/schools/:schoolId/teachers', ...teachers, validate(userListQuerySchema, 'query'), controller.listTeachers);
router.post('/schools/:schoolId/teachers', ...teachers, validate(createTeacherSchema), controller.createTeacher);
router.get('/schools/:schoolId/teachers/:userId', ...userParams(['admin', 'principal'], 'manageTeachers'), controller.getTeacher);
router.patch('/schools/:schoolId/teachers/:userId', ...userParams(['admin', 'principal'], 'manageTeachers'), validate(updateTeacherSchema), controller.updateTeacher);
router.patch('/schools/:schoolId/teachers/:userId/status', ...userParams(['admin', 'principal'], 'manageTeachers'), validate(setActiveSchema), controller.setTeacherActive);
router.delete('/schools/:schoolId/teachers/:userId', ...userParams(['admin', 'principal'], 'manageTeachers'), controller.deleteTeacher);

router.get('/schools/:schoolId/students', ...students, validate(userListQuerySchema, 'query'), controller.listStudents);
router.post('/schools/:schoolId/students', ...students, validate(createStudentSchema), controller.createStudent);
router.get('/schools/:schoolId/students/:userId', ...userParams(['admin', 'principal'], 'manageStudents'), controller.getStudent);
router.patch('/schools/:schoolId/students/:userId', ...userParams(['admin', 'principal'], 'manageStudents'), validate(updateStudentSchema), controller.updateStudent);
router.patch('/schools/:schoolId/students/:userId/status', ...userParams(['admin', 'principal'], 'manageStudents'), validate(setActiveSchema), controller.setStudentActive);
router.delete('/schools/:schoolId/students/:userId', ...userParams(['admin', 'principal'], 'manageStudents'), controller.deleteStudent);

router.get('/schools/:schoolId/settings/principal-permissions', ...schoolAdmins, controller.getPrincipalPermissions);
router.patch('/schools/:schoolId/settings/principal-permissions', ...schoolAdmins, validate(principalPermissionsSchema), controller.updatePrincipalPermissions);

router.get('/schools/:schoolId/academic-sessions', ...academics, controller.listAcademicSessions);
router.post('/schools/:schoolId/academic-sessions', ...academics, validate(createAcademicSessionSchema), controller.createAcademicSession);
router.patch('/schools/:schoolId/academic-sessions/:sessionId', ...sessionParams, validate(updateAcademicSessionSchema), controller.updateAcademicSession);
router.patch('/schools/:schoolId/academic-sessions/:sessionId/current', ...sessionParams, validate(activeAcademicSessionSchema), controller.setCurrentAcademicSession);
router.delete('/schools/:schoolId/academic-sessions/:sessionId', ...sessionParams, controller.deleteAcademicSession);

router.get('/schools/:schoolId/classes', ...academics, validate(academicListQuerySchema, 'query'), controller.listClasses);
router.post('/schools/:schoolId/classes', ...academics, validate(createClassSchema), controller.createClass);
router.patch('/schools/:schoolId/classes/:classId', ...classParams, validate(updateClassSchema), controller.updateClass);
router.delete('/schools/:schoolId/classes/:classId', ...classParams, controller.deleteClass);

router.get('/schools/:schoolId/sections', ...academics, validate(academicListQuerySchema, 'query'), controller.listSections);
router.post('/schools/:schoolId/sections', ...academics, validate(createSectionSchema), controller.createSection);
router.patch('/schools/:schoolId/sections/:sectionId', ...sectionParams, validate(updateSectionSchema), controller.updateSection);
router.delete('/schools/:schoolId/sections/:sectionId', ...sectionParams, controller.deleteSection);

router.get('/schools/:schoolId/subjects', ...academics, validate(userListQuerySchema, 'query'), controller.listSubjects);
router.post('/schools/:schoolId/subjects', ...academics, validate(createSubjectSchema), controller.createSubject);
router.patch('/schools/:schoolId/subjects/:subjectId', ...subjectParams, validate(updateSubjectSchema), controller.updateSubject);
router.delete('/schools/:schoolId/subjects/:subjectId', ...subjectParams, controller.deleteSubject);

router.get('/schools/:schoolId/teacher-subjects', ...academics, controller.listTeacherSubjects);
router.post('/schools/:schoolId/teacher-subjects', ...academics, validate(createTeacherSubjectSchema), controller.createTeacherSubject);
router.delete('/schools/:schoolId/teacher-subjects/:assignmentId', ...assignmentParams, controller.deleteTeacherSubject);

router.get('/schools/:schoolId/timetable', ...academics, validate(academicListQuerySchema, 'query'), controller.listTimetableEntries);
router.post('/schools/:schoolId/timetable', ...academics, validate(createTimetableEntrySchema), controller.createTimetableEntry);
router.patch('/schools/:schoolId/timetable/:timetableEntryId', ...timetableParams, validate(updateTimetableEntrySchema), controller.updateTimetableEntry);
router.delete('/schools/:schoolId/timetable/:timetableEntryId', ...timetableParams, controller.deleteTimetableEntry);

router.get('/schools/:schoolId/enrollments', ...enrollments, validate(enrollmentListQuerySchema, 'query'), controller.listEnrollments);
router.post('/schools/:schoolId/enrollments', ...enrollments, validate(createEnrollmentSchema), controller.createEnrollment);
router.patch('/schools/:schoolId/enrollments/:enrollmentId', ...enrollmentParams, validate(updateEnrollmentSchema), controller.updateEnrollment);

export default router;
