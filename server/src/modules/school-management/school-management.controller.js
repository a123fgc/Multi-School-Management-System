import { asyncHandler } from '../../middleware/asyncHandler.js';
import { schoolManagementService } from './school-management.service.js';

function actor(request) {
  return { user: request.user, ipAddress: request.ip };
}

export function createSchoolManagementController(service = schoolManagementService) {
  const listUsers = (role) => asyncHandler(async (request, response) => {
    response.json(await service.listUsers(request.tenantPool, role, request.query));
  });
  const getUser = (role) => asyncHandler(async (request, response) => {
    response.json(await service.getUser(request.tenantPool, role, request.params.userId));
  });
  const createUser = (role) => asyncHandler(async (request, response) => {
    const result = await service[`create${role[0].toUpperCase()}${role.slice(1)}`](
      request.tenantPool,
      request.body,
      actor(request),
    );
    response.status(201).json(result);
  });
  const updateUser = (role) => asyncHandler(async (request, response) => {
    response.json(await service.updateUser(
      request.tenantPool,
      role,
      request.params.userId,
      request.body,
      actor(request),
    ));
  });
  const setUserActive = (role) => asyncHandler(async (request, response) => {
    response.json(await service.setUserActive(
      request.tenantPool,
      role,
      request.params.userId,
      request.body.isActive,
      actor(request),
    ));
  });
  const deleteUser = (role) => asyncHandler(async (request, response) => {
    response.json(await service.deleteUser(
      request.tenantPool,
      role,
      request.params.userId,
      actor(request),
    ));
  });

  return {
    listPrincipals: listUsers('principal'),
    getPrincipal: getUser('principal'),
    createPrincipal: createUser('principal'),
    updatePrincipal: updateUser('principal'),
    setPrincipalActive: setUserActive('principal'),
    deletePrincipal: deleteUser('principal'),
    listTeachers: listUsers('teacher'),
    getTeacher: getUser('teacher'),
    createTeacher: createUser('teacher'),
    updateTeacher: updateUser('teacher'),
    setTeacherActive: setUserActive('teacher'),
    deleteTeacher: deleteUser('teacher'),
    listStudents: listUsers('student'),
    getStudent: getUser('student'),
    createStudent: createUser('student'),
    updateStudent: updateUser('student'),
    setStudentActive: setUserActive('student'),
    deleteStudent: deleteUser('student'),
    getPrincipalPermissions: asyncHandler(async (request, response) => {
      response.json(await service.getPrincipalPermissions(request.tenantPool));
    }),
    updatePrincipalPermissions: asyncHandler(async (request, response) => {
      response.json(await service.updatePrincipalPermissions(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    listAcademicSessions: asyncHandler(async (request, response) => {
      response.json({ items: await service.listAcademicSessions(request.tenantPool) });
    }),
    createAcademicSession: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createAcademicSession(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    updateAcademicSession: asyncHandler(async (request, response) => {
      response.json(await service.updateAcademicSession(
        request.tenantPool,
        request.params.sessionId,
        request.body,
        actor(request),
      ));
    }),
    setCurrentAcademicSession: asyncHandler(async (request, response) => {
      response.json(await service.setCurrentAcademicSession(
        request.tenantPool,
        request.params.sessionId,
        request.body.isCurrent,
        actor(request),
      ));
    }),
    deleteAcademicSession: asyncHandler(async (request, response) => {
      response.json(await service.deleteAcademicSession(
        request.tenantPool,
        request.params.sessionId,
        actor(request),
      ));
    }),
    listClasses: asyncHandler(async (request, response) => {
      response.json({ items: await service.listClasses(request.tenantPool, request.query) });
    }),
    createClass: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createClass(request.tenantPool, request.body, actor(request)));
    }),
    updateClass: asyncHandler(async (request, response) => {
      response.json(await service.updateClass(
        request.tenantPool,
        request.params.classId,
        request.body,
        actor(request),
      ));
    }),
    deleteClass: asyncHandler(async (request, response) => {
      response.json(await service.deleteClass(request.tenantPool, request.params.classId, actor(request)));
    }),
    listSections: asyncHandler(async (request, response) => {
      response.json({ items: await service.listSections(request.tenantPool, request.query) });
    }),
    createSection: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createSection(request.tenantPool, request.body, actor(request)));
    }),
    updateSection: asyncHandler(async (request, response) => {
      response.json(await service.updateSection(
        request.tenantPool,
        request.params.sectionId,
        request.body,
        actor(request),
      ));
    }),
    deleteSection: asyncHandler(async (request, response) => {
      response.json(await service.deleteSection(request.tenantPool, request.params.sectionId, actor(request)));
    }),
    listSubjects: asyncHandler(async (request, response) => {
      response.json(await service.listSubjects(request.tenantPool, request.query));
    }),
    createSubject: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createSubject(request.tenantPool, request.body, actor(request)));
    }),
    updateSubject: asyncHandler(async (request, response) => {
      response.json(await service.updateSubject(
        request.tenantPool,
        request.params.subjectId,
        request.body,
        actor(request),
      ));
    }),
    deleteSubject: asyncHandler(async (request, response) => {
      response.json(await service.deleteSubject(request.tenantPool, request.params.subjectId, actor(request)));
    }),
    listTeacherSubjects: asyncHandler(async (request, response) => {
      response.json({ items: await service.listTeacherSubjects(request.tenantPool) });
    }),
    createTeacherSubject: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createTeacherSubject(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    deleteTeacherSubject: asyncHandler(async (request, response) => {
      response.json(await service.deleteTeacherSubject(
        request.tenantPool,
        request.params.assignmentId,
        actor(request),
      ));
    }),
    listTimetableEntries: asyncHandler(async (request, response) => {
      response.json({ items: await service.listTimetableEntries(request.tenantPool, request.query) });
    }),
    createTimetableEntry: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createTimetableEntry(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    updateTimetableEntry: asyncHandler(async (request, response) => {
      response.json(await service.updateTimetableEntry(
        request.tenantPool,
        request.params.timetableEntryId,
        request.body,
        actor(request),
      ));
    }),
    deleteTimetableEntry: asyncHandler(async (request, response) => {
      response.json(await service.deleteTimetableEntry(
        request.tenantPool,
        request.params.timetableEntryId,
        actor(request),
      ));
    }),
    listEnrollments: asyncHandler(async (request, response) => {
      response.json(await service.listEnrollments(request.tenantPool, request.query));
    }),
    createEnrollment: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createEnrollment(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    updateEnrollment: asyncHandler(async (request, response) => {
      response.json(await service.updateEnrollment(
        request.tenantPool,
        request.params.enrollmentId,
        request.body,
        actor(request),
      ));
    }),
  };
}

export const schoolManagementController = createSchoolManagementController();
