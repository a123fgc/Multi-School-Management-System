import { Router } from 'express';
import { authController } from './auth.controller.js';
import {
  changePasswordSchema,
  logoutSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  userIdParamsSchema,
} from './auth.schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { authRateLimiter, passwordRecoveryRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';

const router = Router();

router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authRateLimiter, validate(refreshSchema), authController.refresh);
router.post('/logout', validate(logoutSchema), authController.logout);

router.get('/me', authenticate, authController.me);
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);

router.post(
  '/password-resets/:userId',
  authenticate,
  authorize('admin', 'super_admin'),
  passwordRecoveryRateLimiter,
  validate(userIdParamsSchema, 'params'),
  authController.initiatePasswordReset,
);
router.post(
  '/reset-password',
  passwordRecoveryRateLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword,
);

export default router;
