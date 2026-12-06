import { authService } from './auth.service.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';

export function createAuthController(service = authService) {
  return {
    platformLogin: asyncHandler(async (request, response) => {
      response.json(await service.loginPlatform(request.body));
    }),
    schoolLogin: asyncHandler(async (request, response) => {
      response.json(await service.loginSchool(request.body));
    }),
    platformRefresh: asyncHandler(async (request, response) => {
      response.json(await service.refreshTokens(request.body.refreshToken, 'platform'));
    }),
    schoolRefresh: asyncHandler(async (request, response) => {
      response.json(await service.refreshTokens(request.body.refreshToken, 'school'));
    }),
    platformLogout: asyncHandler(async (request, response) => {
      await service.logout(request.body.refreshToken, 'platform');
      response.status(204).end();
    }),
    schoolLogout: asyncHandler(async (request, response) => {
      await service.logout(request.body.refreshToken, 'school');
      response.status(204).end();
    }),
    me: (request, response) => response.json({ user: request.user }),
    changePassword: asyncHandler(async (request, response) => {
      await service.changePassword(request.user, request.body);
      response.status(204).end();
    }),
    platformForgotPassword: asyncHandler(async (request, response) => {
      response.status(202).json(await service.requestPasswordReset('platform', request.body));
    }),
    schoolForgotPassword: asyncHandler(async (request, response) => {
      response.status(202).json(await service.requestPasswordReset('school', request.body));
    }),
    platformResetPassword: asyncHandler(async (request, response) => {
      await service.resetPassword('platform', request.body);
      response.status(204).end();
    }),
    schoolResetPassword: asyncHandler(async (request, response) => {
      await service.resetPassword('school', request.body);
      response.status(204).end();
    }),
    schoolContext: asyncHandler(async (request, response) => {
      await request.tenantPool.query('SELECT 1');
      response.json({
        school: request.school,
        database: { status: 'connected' },
      });
    }),
  };
}

export const authController = createAuthController();
