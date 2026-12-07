import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { superAdminController } from './super-admin.controller.js';
import {
  activeStatusSchema,
  adminParamsSchema,
  assignmentParamsSchema,
  auditQuerySchema,
  createAdminSchema,
  createAssignmentSchema,
  createSchoolSchema,
  deleteAdminSchema,
  deleteSchoolSchema,
  listQuerySchema,
  schoolParamsSchema,
  updateAdminSchema,
  updateSettingsSchema,
} from './super-admin.schema.js';

const router = Router();

router.use(authenticate, authorize('super_admin'));

router.get('/dashboard', superAdminController.dashboard);

router.get('/admins', validate(listQuerySchema, 'query'), superAdminController.listAdmins);
router.post('/admins', validate(createAdminSchema), superAdminController.createAdmin);
router.get('/admins/:adminId', validate(adminParamsSchema, 'params'), superAdminController.getAdmin);
router.patch(
  '/admins/:adminId',
  validate(adminParamsSchema, 'params'),
  validate(updateAdminSchema),
  superAdminController.updateAdmin,
);
router.patch(
  '/admins/:adminId/status',
  validate(adminParamsSchema, 'params'),
  validate(activeStatusSchema),
  superAdminController.setAdminActive,
);
router.delete(
  '/admins/:adminId',
  validate(adminParamsSchema, 'params'),
  validate(deleteAdminSchema),
  superAdminController.deleteAdmin,
);

router.get('/schools', validate(listQuerySchema, 'query'), superAdminController.listSchools);
router.post('/schools', validate(createSchoolSchema), superAdminController.createSchool);
router.patch(
  '/schools/:schoolId/status',
  validate(schoolParamsSchema, 'params'),
  validate(activeStatusSchema),
  superAdminController.setSchoolActive,
);
router.delete(
  '/schools/:schoolId',
  validate(schoolParamsSchema, 'params'),
  validate(deleteSchoolSchema),
  superAdminController.deleteSchool,
);

router.get('/assignments', validate(listQuerySchema, 'query'), superAdminController.listAssignments);
router.post(
  '/assignments',
  validate(createAssignmentSchema),
  superAdminController.createAssignment,
);
router.delete(
  '/assignments/:schoolId/:adminId',
  validate(assignmentParamsSchema, 'params'),
  superAdminController.deleteAssignment,
);

router.get('/settings', superAdminController.getSettings);
router.patch('/settings', validate(updateSettingsSchema), superAdminController.updateSettings);
router.get('/audit-logs', validate(auditQuerySchema, 'query'), superAdminController.listAuditLogs);

export default router;
