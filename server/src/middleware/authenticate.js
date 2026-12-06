import { authService } from '../modules/auth/auth.service.js';
import { AuthError } from '../utils/authError.js';
import { asyncHandler } from './asyncHandler.js';

export function createAuthenticate({ service = authService } = {}) {
  return asyncHandler(async (request, _response, next) => {
    const authorization = request.get('authorization');
    const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? '');
    if (!match) {
      throw new AuthError('A bearer access token is required.', 401, 'AUTHENTICATION_REQUIRED');
    }

    request.user = await service.authenticateAccessToken(match[1]);
    next();
  });
}

export const authenticate = createAuthenticate();
