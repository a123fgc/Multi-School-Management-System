import { asyncHandler } from './asyncHandler.js';
import { AuthError } from '../utils/authError.js';
import { schoolManagementService } from '../modules/school-management/school-management.service.js';

export function requirePrincipalPermission(permission, service = schoolManagementService) {
  return asyncHandler(async (request, _response, next) => {
    if (request.user?.role === 'admin') {
      next();
      return;
    }
    if (request.user?.role !== 'principal') {
      throw new AuthError('You are not allowed to perform this action.', 403, 'FORBIDDEN');
    }

    const permissions = await service.getPrincipalPermissions(request.tenantPool);
    if (!permissions[permission]) {
      throw new AuthError('Your school account does not have permission for this action.', 403, 'FORBIDDEN');
    }
    next();
  });
}
