import { asyncHandler } from '../../middleware/asyncHandler.js';
import { authRepository } from '../auth/auth.repository.js';

export function createAdminController(repository = authRepository) {
  return {
    listSchools: asyncHandler(async (request, response) => {
      const items = await repository.listAdminSchools(request.user.id);
      response.json({ items });
    }),
  };
}

export const adminController = createAdminController();
