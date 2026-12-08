import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requirePrincipalPermission } from '../../middleware/requirePrincipalPermission.js';
import { tenantResolver } from '../../middleware/tenantResolver.js';
import { validate } from '../../middleware/validate.js';
import { phase10Controller as controller } from './phase10.controller.js';
import {
  announcementInputSchema,
  announcementListSchema,
  announcementParamsSchema,
  announcementUpdateSchema,
  auditParamsSchema,
  notificationListSchema,
  notificationParamsSchema,
  notificationReadSchema,
  reportQuerySchema,
  schoolParamsSchema,
  schoolSettingsSchema,
} from './phase10.schema.js';

const router = Router();

function schoolScope(roles, paramsSchema = schoolParamsSchema) {
  return [
    authenticate,
    validate(paramsSchema, 'params'),
    authorize(...roles),
    tenantResolver,
  ];
}

const schoolUsers = schoolScope(['admin', 'principal', 'teacher', 'student']);
const announcementsManagement = [
  ...schoolScope(['admin', 'principal']),
  requirePrincipalPermission('manageAnnouncements'),
];
const reportReaders = schoolScope(['admin', 'principal']);
const feeReportReaders = [
  ...schoolScope(['admin', 'principal']),
  requirePrincipalPermission('manageFees'),
];
const studentNotifications = schoolScope(['principal', 'teacher', 'student']);

router.get(
  '/schools/:schoolId/announcements',
  ...schoolUsers,
  validate(announcementListSchema, 'query'),
  controller.listAnnouncements,
);
router.post(
  '/schools/:schoolId/announcements',
  ...announcementsManagement,
  validate(announcementInputSchema),
  controller.createAnnouncement,
);
router.patch(
  '/schools/:schoolId/announcements/:announcementId',
  ...schoolScope(['admin', 'principal'], announcementParamsSchema),
  requirePrincipalPermission('manageAnnouncements'),
  validate(announcementUpdateSchema),
  controller.updateAnnouncement,
);
router.post(
  '/schools/:schoolId/announcements/:announcementId/publish',
  ...schoolScope(['admin', 'principal'], announcementParamsSchema),
  requirePrincipalPermission('manageAnnouncements'),
  controller.publishAnnouncement,
);
router.post(
  '/schools/:schoolId/announcements/:announcementId/unpublish',
  ...schoolScope(['admin', 'principal'], announcementParamsSchema),
  requirePrincipalPermission('manageAnnouncements'),
  controller.unpublishAnnouncement,
);
router.delete(
  '/schools/:schoolId/announcements/:announcementId',
  ...schoolScope(['admin', 'principal'], announcementParamsSchema),
  requirePrincipalPermission('manageAnnouncements'),
  controller.deleteAnnouncement,
);

router.get(
  '/schools/:schoolId/notifications/me',
  ...studentNotifications,
  validate(notificationListSchema, 'query'),
  controller.listNotifications,
);
router.patch(
  '/schools/:schoolId/notifications/:notificationId',
  ...schoolScope(['principal', 'teacher', 'student'], notificationParamsSchema),
  validate(notificationReadSchema),
  controller.markNotificationRead,
);
router.post(
  '/schools/:schoolId/notifications/read-all',
  ...studentNotifications,
  controller.markAllNotificationsRead,
);

router.get('/schools/:schoolId/settings', ...schoolScope(['admin']), controller.getSchoolSettings);
router.patch(
  '/schools/:schoolId/settings',
  ...schoolScope(['admin']),
  validate(schoolSettingsSchema),
  controller.updateSchoolSettings,
);

router.get('/schools/:schoolId/reports/options', ...reportReaders, controller.reportOptions);
router.get(
  '/schools/:schoolId/reports/overview',
  ...reportReaders,
  controller.overview,
);
router.get(
  '/schools/:schoolId/reports/attendance',
  ...reportReaders,
  validate(reportQuerySchema, 'query'),
  controller.attendanceReport,
);
router.get(
  '/schools/:schoolId/reports/classes',
  ...reportReaders,
  validate(reportQuerySchema, 'query'),
  controller.classReport,
);
router.get(
  '/schools/:schoolId/reports/academic',
  ...reportReaders,
  validate(reportQuerySchema, 'query'),
  controller.academicReport,
);
router.get(
  '/schools/:schoolId/reports/pending-fees',
  ...feeReportReaders,
  validate(reportQuerySchema, 'query'),
  controller.pendingFeesReport,
);
router.get(
  '/schools/:schoolId/audit-logs',
  ...schoolScope(['admin']),
  validate(auditParamsSchema, 'query'),
  controller.listAuditLogs,
);

export default router;
