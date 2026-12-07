import { asyncHandler } from '../../middleware/asyncHandler.js';
import { superAdminService } from './super-admin.service.js';

export function createSuperAdminController(service = superAdminService) {
  const actor = (request) => ({ user: request.user, ipAddress: request.ip });
  return {
    dashboard: asyncHandler(async (_request, response) => {
      response.json(await service.getDashboard());
    }),
    listAdmins: asyncHandler(async (request, response) => {
      response.json(await service.listAdmins(request.query));
    }),
    getAdmin: asyncHandler(async (request, response) => {
      response.json(await service.getAdmin(request.params.adminId));
    }),
    createAdmin: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createAdmin(request.body, actor(request)));
    }),
    updateAdmin: asyncHandler(async (request, response) => {
      response.json(await service.updateAdmin(
        request.params.adminId,
        request.body,
        actor(request),
      ));
    }),
    setAdminActive: asyncHandler(async (request, response) => {
      response.json(await service.setAdminActive(
        request.params.adminId,
        request.body.isActive,
        actor(request),
      ));
    }),
    deleteAdmin: asyncHandler(async (request, response) => {
      response.json(await service.deleteAdmin(
        request.params.adminId,
        request.body.confirmationEmail,
        actor(request),
      ));
    }),
    listSchools: asyncHandler(async (request, response) => {
      response.json(await service.listSchools(request.query));
    }),
    createSchool: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createSchool(request.body, actor(request)));
    }),
    setSchoolActive: asyncHandler(async (request, response) => {
      response.json(await service.setSchoolActive(
        request.params.schoolId,
        request.body.isActive,
        actor(request),
      ));
    }),
    deleteSchool: asyncHandler(async (request, response) => {
      response.json(await service.deleteSchool(
        request.params.schoolId,
        request.body.confirmationCode,
        actor(request),
      ));
    }),
    listAssignments: asyncHandler(async (request, response) => {
      response.json(await service.listAssignments(request.query));
    }),
    createAssignment: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createAssignment(request.body, actor(request)));
    }),
    deleteAssignment: asyncHandler(async (request, response) => {
      response.json(await service.deleteAssignment(request.params, actor(request)));
    }),
    getSettings: asyncHandler(async (_request, response) => {
      response.json(await service.getSettings());
    }),
    updateSettings: asyncHandler(async (request, response) => {
      response.json(await service.updateSettings(request.body.maxSchools, actor(request)));
    }),
    listAuditLogs: asyncHandler(async (request, response) => {
      response.json(await service.listAuditLogs(request.query));
    }),
  };
}

export const superAdminController = createSuperAdminController();
