import { asyncHandler } from '../../middleware/asyncHandler.js';
import { classroomService } from './classroom.service.js';

function actor(request) {
  return { user: request.user, ipAddress: request.ip };
}

export function createClassroomController(service = classroomService) {
  return {
    assignments: asyncHandler(async (request, response) => {
      response.json({ items: await service.listAssignments(request.tenantPool, request.user) });
    }),
    students: asyncHandler(async (request, response) => {
      response.json(await service.listStudents(request.tenantPool, request.query));
    }),
    listAttendance: asyncHandler(async (request, response) => {
      response.json(await service.listAttendance(request.tenantPool, request.query, request.user));
    }),
    attendanceSheet: asyncHandler(async (request, response) => {
      response.json({ items: await service.getAttendanceSheet(request.tenantPool, request.query, request.user) });
    }),
    saveAttendanceSheet: asyncHandler(async (request, response) => {
      response.json({ items: await service.saveAttendanceSheet(request.tenantPool, request.body, actor(request)) });
    }),
    teacherAttendance: asyncHandler(async (request, response) => {
      response.json(await service.listTeacherAttendance(request.tenantPool, request.query, request.user));
    }),
    teacherAttendanceMe: asyncHandler(async (request, response) => {
      response.json(await service.listTeacherAttendance(
        request.tenantPool,
        { page: 1, pageSize: 100 },
        request.user,
      ));
    }),
    teacherAttendanceSheet: asyncHandler(async (request, response) => {
      response.json({ items: await service.getTeacherAttendanceSheet(request.tenantPool, request.query.date) });
    }),
    saveTeacherAttendanceSheet: asyncHandler(async (request, response) => {
      response.json({ items: await service.saveTeacherAttendanceSheet(request.tenantPool, request.body, actor(request)) });
    }),
    listHomework: asyncHandler(async (request, response) => {
      response.json(await service.listHomework(request.tenantPool, request.query, request.user));
    }),
    createHomework: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createHomework(request.tenantPool, request.body, actor(request)));
    }),
    updateHomework: asyncHandler(async (request, response) => {
      response.json(await service.updateHomework(
        request.tenantPool,
        request.params.homeworkId,
        request.body,
        actor(request),
      ));
    }),
    deleteHomework: asyncHandler(async (request, response) => {
      response.json(await service.deleteHomework(request.tenantPool, request.params.homeworkId, actor(request)));
    }),
    listExams: asyncHandler(async (request, response) => {
      response.json(await service.listExams(request.tenantPool, request.query, request.user));
    }),
    createExam: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createExam(request.tenantPool, request.body, actor(request)));
    }),
    updateExam: asyncHandler(async (request, response) => {
      response.json(await service.updateExam(
        request.tenantPool,
        request.params.examId,
        request.body,
        actor(request),
      ));
    }),
    deleteExam: asyncHandler(async (request, response) => {
      response.json(await service.deleteExam(request.tenantPool, request.params.examId, actor(request)));
    }),
    marksSheet: asyncHandler(async (request, response) => {
      response.json(await service.getMarksSheet(request.tenantPool, request.query.examId, request.user));
    }),
    saveMarksSheet: asyncHandler(async (request, response) => {
      response.json(await service.saveMarksSheet(
        request.tenantPool,
        request.params.examId,
        request.body.records,
        actor(request),
      ));
    }),
    results: asyncHandler(async (request, response) => {
      response.json(await service.listResults(request.tenantPool, request.query, request.user));
    }),
    dashboard: asyncHandler(async (request, response) => {
      response.json(await service.getDashboard(request.tenantPool, request.user));
    }),
  };
}

export const classroomController = createClassroomController();
