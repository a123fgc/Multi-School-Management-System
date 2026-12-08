import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import { authController } from '../modules/auth/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { schoolIdParamsSchema } from '../modules/auth/auth.schema.js';
import { validate } from '../middleware/validate.js';
import { tenantResolver } from '../middleware/tenantResolver.js';
import superAdminRoutes from '../modules/super-admin/super-admin.routes.js';
import adminRoutes from '../modules/admin/admin.routes.js';
import schoolManagementRoutes from '../modules/school-management/school-management.routes.js';
import classroomRoutes from '../modules/classroom/classroom.routes.js';
import feesRoutes from '../modules/fees/fees.routes.js';
import phase10Routes from '../modules/phase10/phase10.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/admin', adminRoutes);
router.use(schoolManagementRoutes);
router.use(classroomRoutes);
router.use(feesRoutes);
router.use(phase10Routes);
router.get(
  '/schools/:schoolId/context',
  authenticate,
  validate(schoolIdParamsSchema, 'params'),
  authorize('admin', 'principal', 'teacher', 'student'),
  tenantResolver,
  authController.schoolContext,
);

export default router;
