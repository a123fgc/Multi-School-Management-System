import { Router } from 'express';
import { authController } from './auth.controller.js';
import {
  changePasswordSchema,
  logoutSchema,
  platformForgotPasswordSchema,
  platformLoginSchema,
  platformResetPasswordSchema,
  refreshSchema,
  schoolForgotPasswordSchema,
  schoolLoginSchema,
  schoolResetPasswordSchema,
} from './auth.schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authRateLimiter, passwordRecoveryRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';

const router = Router();

router.post(
  '/platform/login',
  authRateLimiter,
  validate(platformLoginSchema),
  authController.platformLogin,
);
router.post(
  '/school/login',
  authRateLimiter,
  validate(schoolLoginSchema),
  authController.schoolLogin,
);
router.post('/platform/refresh', authRateLimiter, validate(refreshSchema), authController.platformRefresh);
router.post('/school/refresh', authRateLimiter, validate(refreshSchema), authController.schoolRefresh);
router.post('/platform/logout', validate(logoutSchema), authController.platformLogout);
router.post('/school/logout', validate(logoutSchema), authController.schoolLogout);

router.get('/me', authenticate, authController.me);
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);

router.post(
  '/platform/forgot-password',
  passwordRecoveryRateLimiter,
  validate(platformForgotPasswordSchema),
  authController.platformForgotPassword,
);
router.post(
  '/school/forgot-password',
  passwordRecoveryRateLimiter,
  validate(schoolForgotPasswordSchema),
  authController.schoolForgotPassword,
);
router.post(
  '/platform/reset-password',
  passwordRecoveryRateLimiter,
  validate(platformResetPasswordSchema),
  authController.platformResetPassword,
);
router.post(
  '/school/reset-password',
  passwordRecoveryRateLimiter,
  validate(schoolResetPasswordSchema),
  authController.schoolResetPassword,
);

export default router;
