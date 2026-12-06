import { authRepository } from '../modules/auth/auth.repository.js';
import { AuthError } from '../utils/authError.js';
import { asyncHandler } from './asyncHandler.js';

export function createTenantResolver({ repository = authRepository } = {}) {
  return asyncHandler(async (request, _response, next) => {
    const user = request.user;
    const schoolId = request.params.schoolId;

    if (!user || user.role === 'super_admin') {
      throw new AuthError('This account cannot access a school database.', 403, 'FORBIDDEN');
    }

    const school = await repository.getSchoolById(schoolId);
    if (!school || !school.isActive) {
      throw new AuthError('School is unavailable.', 403, 'SCHOOL_UNAVAILABLE');
    }

    if (user.role === 'admin' && user.scope === 'platform') {
      const assigned = await repository.isAdminAssignedToSchool(user.id, school.id);
      if (!assigned) {
        throw new AuthError('This admin is not assigned to the requested school.', 403, 'FORBIDDEN');
      }
    } else if (
      user.scope !== 'school'
      || user.school?.id !== school.id
      || !['principal', 'teacher', 'student'].includes(user.role)
    ) {
      throw new AuthError('This account cannot access the requested school.', 403, 'FORBIDDEN');
    }

    const pool = await repository.getPoolForSchool(school);
    if (!pool) {
      throw new AuthError('School database is unavailable.', 503, 'SCHOOL_DATABASE_UNAVAILABLE');
    }

    request.school = {
      id: school.id,
      name: school.name,
      schoolCode: school.schoolCode,
    };
    request.tenantPool = pool;
    next();
  });
}

export const tenantResolver = createTenantResolver();
