import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { adminController } from './admin.controller.js';

const router = Router();

router.use(authenticate, authorize('admin'));
router.get('/schools', adminController.listSchools);

export default router;
