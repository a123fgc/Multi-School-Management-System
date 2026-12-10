import { authService } from './auth.service.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';

export function createAuthController(service = authService) {
  return {
    login: asyncHandler(async (request, response) => {
      response.json(await service.login(request.body));
    }),
    refresh: asyncHandler(async (request, response) => {
      response.json(await service.refreshTokens(request.body.refreshToken));
    }),
    logout: asyncHandler(async (request, response) => {
      await service.logout(request.body.refreshToken);
      response.status(204).end();
    }),
    me: (request, response) => response.json({ user: request.user }),
    changePassword: asyncHandler(async (request, response) => {
      await service.changePassword(request.user, request.body);
      response.status(204).end();
    }),
    initiatePasswordReset: asyncHandler(async (request, response) => {
      response.status(202).json(
        await service.initiatePasswordReset(request.user, request.params.userId),
      );
    }),
    resetPassword: asyncHandler(async (request, response) => {
      await service.resetPassword(request.body);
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
