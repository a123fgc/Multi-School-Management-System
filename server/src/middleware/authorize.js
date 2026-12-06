import { AuthError } from '../utils/authError.js';

export function authorize(...allowedRoles) {
  if (allowedRoles.length === 0) {
    throw new Error('authorize requires at least one role.');
  }

  const roles = new Set(allowedRoles);
  return (request, _response, next) => {
    if (!request.user) {
      next(new AuthError('Authentication is required.', 401, 'AUTHENTICATION_REQUIRED'));
      return;
    }
    if (!roles.has(request.user.role)) {
      next(new AuthError('You are not allowed to perform this action.', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
