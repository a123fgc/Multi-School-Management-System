import { asyncHandler } from '../../middleware/asyncHandler.js';
import { phase10Service } from './phase10.service.js';

function actor(request) {
  return { user: request.user, ipAddress: request.ip };
}

export function createPhase10Controller(service = phase10Service) {
  return {
    listAnnouncements: asyncHandler(async (request, response) => {
      response.json(await service.listAnnouncements(
        request.tenantPool,
        request.query,
        request.user,
      ));
    }),
    createAnnouncement: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createAnnouncement(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    updateAnnouncement: asyncHandler(async (request, response) => {
      response.json(await service.updateAnnouncement(
        request.tenantPool,
        request.params.announcementId,
        request.body,
        actor(request),
      ));
    }),
    deleteAnnouncement: asyncHandler(async (request, response) => {
      response.json(await service.deleteAnnouncement(
        request.tenantPool,
        request.params.announcementId,
        actor(request),
      ));
    }),
    publishAnnouncement: asyncHandler(async (request, response) => {
      response.json(await service.publishAnnouncement(
        request.tenantPool,
        request.params.announcementId,
        actor(request),
      ));
    }),
    unpublishAnnouncement: asyncHandler(async (request, response) => {
      response.json(await service.unpublishAnnouncement(
        request.tenantPool,
        request.params.announcementId,
        actor(request),
      ));
    }),
    listNotifications: asyncHandler(async (request, response) => {
      response.json(await service.listNotifications(
        request.tenantPool,
        request.user.id,
        request.query,
      ));
    }),
    markNotificationRead: asyncHandler(async (request, response) => {
      response.json(await service.markNotificationRead(
        request.tenantPool,
        request.params.notificationId,
        request.user.id,
        request.body.read,
      ));
    }),
    markAllNotificationsRead: asyncHandler(async (request, response) => {
      response.json(await service.markAllNotificationsRead(request.tenantPool, request.user.id));
    }),
    getSchoolSettings: asyncHandler(async (request, response) => {
      response.json(await service.getSchoolSettings(request.tenantPool));
    }),
    updateSchoolSettings: asyncHandler(async (request, response) => {
      response.json(await service.updateSchoolSettings(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    reportOptions: asyncHandler(async (request, response) => {
      response.json(await service.reportOptions(request.tenantPool));
    }),
    overview: asyncHandler(async (request, response) => {
      response.json(await service.overview(request.tenantPool, request.user));
    }),
    attendanceReport: asyncHandler(async (request, response) => {
      response.json(await service.attendanceReport(request.tenantPool, request.query));
    }),
    classReport: asyncHandler(async (request, response) => {
      response.json(await service.classReport(request.tenantPool, request.query));
    }),
    academicReport: asyncHandler(async (request, response) => {
      response.json(await service.academicReport(request.tenantPool, request.query));
    }),
    pendingFeesReport: asyncHandler(async (request, response) => {
      response.json(await service.pendingFeesReport(request.tenantPool, request.query));
    }),
    listAuditLogs: asyncHandler(async (request, response) => {
      response.json(await service.listAuditLogs(request.tenantPool, request.query));
    }),
  };
}

export const phase10Controller = createPhase10Controller();
