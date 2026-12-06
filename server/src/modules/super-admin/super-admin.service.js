import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { AuthError } from '../../utils/authError.js';
import { superAdminRepository } from './super-admin.repository.js';

function actorDetails(user, ipAddress) {
  return {
    actorId: user.id,
    ipAddress: ipAddress ?? null,
  };
}

function requireRecord(record, entity) {
  if (!record) {
    throw new AuthError(`${entity} was not found.`, 404, 'RESOURCE_NOT_FOUND');
  }
  return record;
}

export class SuperAdminService {
  constructor({
    repository = superAdminRepository,
    bcryptRounds = env.auth.bcryptRounds,
  } = {}) {
    this.repository = repository;
    this.bcryptRounds = bcryptRounds;
  }

  getDashboard() {
    return this.repository.getDashboard();
  }

  listAdmins(filters) {
    return this.repository.listAdmins(filters);
  }

  async getAdmin(adminId) {
    return requireRecord(await this.repository.getAdmin(adminId), 'Admin');
  }

  async createAdmin(input, actor) {
    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    try {
      return await this.repository.createAdmin({
        email: input.email,
        fullName: input.fullName,
        passwordHash,
      }, actorDetails(actor.user, actor.ipAddress));
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'platform_users_email_lower_unique') {
        throw new AuthError('An account with this email already exists.', 409, 'EMAIL_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async updateAdmin(adminId, changes, actor) {
    try {
      return requireRecord(
        await this.repository.updateAdmin(
          adminId,
          changes,
          actorDetails(actor.user, actor.ipAddress),
        ),
        'Admin',
      );
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'platform_users_email_lower_unique') {
        throw new AuthError('An account with this email already exists.', 409, 'EMAIL_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async setAdminActive(adminId, isActive, actor) {
    return requireRecord(
      await this.repository.setAdminActive(
        adminId,
        isActive,
        actorDetails(actor.user, actor.ipAddress),
      ),
      'Admin',
    );
  }

  async deleteAdmin(adminId, confirmationEmail, actor) {
    const admin = await this.getAdmin(adminId);
    if (admin.email.toLowerCase() !== confirmationEmail.toLowerCase()) {
      throw new AuthError('The confirmation email does not match this admin.', 400, 'CONFIRMATION_MISMATCH');
    }
    const deleted = await this.repository.deleteAdmin(
      adminId,
      confirmationEmail,
      actorDetails(actor.user, actor.ipAddress),
    );
    if (deleted?.confirmationMismatch) {
      throw new AuthError(
        'The admin email changed. Review the current account and confirm again.',
        409,
        'CONFIRMATION_MISMATCH',
      );
    }
    if (!deleted) {
      throw new AuthError('Admin was not found.', 404, 'RESOURCE_NOT_FOUND');
    }
    return { id: adminId };
  }

  listSchools(filters) {
    return this.repository.listSchools(filters);
  }

  async setSchoolActive(schoolId, isActive, actor) {
    return requireRecord(
      await this.repository.setSchoolActive(
        schoolId,
        isActive,
        actorDetails(actor.user, actor.ipAddress),
      ),
      'School',
    );
  }

  listAssignments(filters) {
    return this.repository.listAssignments(filters);
  }

  async createAssignment(input, actor) {
    const result = await this.repository.createAssignment(
      input,
      actorDetails(actor.user, actor.ipAddress),
    );
    if (result?.conflict) {
      throw new AuthError('This admin is already assigned to the school.', 409, 'ASSIGNMENT_EXISTS');
    }
    return requireRecord(result, 'Active admin or school');
  }

  async deleteAssignment(input, actor) {
    const deleted = await this.repository.deleteAssignment(
      input,
      actorDetails(actor.user, actor.ipAddress),
    );
    if (!deleted) {
      throw new AuthError('Admin-school assignment was not found.', 404, 'ASSIGNMENT_NOT_FOUND');
    }
    return { schoolId: input.schoolId, adminId: input.adminId };
  }

  async getSettings() {
    return requireRecord(await this.repository.getSettings(), 'Platform settings');
  }

  async updateSettings(maxSchools, actor) {
    const result = await this.repository.updateSettings(
      maxSchools,
      actorDetails(actor.user, actor.ipAddress),
    );
    if (result.limitExceeded) {
      throw new AuthError(
        `Maximum schools cannot be lower than the current total of ${result.schoolCount}.`,
        400,
        'SCHOOL_LIMIT_BELOW_CURRENT_TOTAL',
      );
    }
    return result;
  }

  listAuditLogs(filters) {
    return this.repository.listAuditLogs(filters);
  }

  async deleteSchool(schoolId, confirmationCode, actor) {
    const auditActor = actorDetails(actor.user, actor.ipAddress);
    return this.repository.withSchoolDeletionLock(schoolId, async (administrationClient) => {
      const school = await this.repository.getSchoolForDeletion(schoolId);
      requireRecord(school, 'School');
      if (school.school_code.toLowerCase() !== confirmationCode.toLowerCase()) {
        throw new AuthError('The confirmation code does not match this school.', 400, 'CONFIRMATION_MISMATCH');
      }

      const marked = await this.repository.markSchoolForDeletion(school, auditActor);
      if (!marked) {
        throw new AuthError('School was not found.', 404, 'RESOURCE_NOT_FOUND');
      }

      try {
        await this.repository.dropSchoolDatabase(school.database_name, administrationClient);
      } catch (error) {
        try {
          await this.repository.logSchoolDeletionFailure(
            school,
            auditActor,
            error.code ?? 'DATABASE_DROP_FAILED',
          );
        } catch (auditError) {
          throw new AggregateError(
            [error, auditError],
            'Tenant database deletion and failure auditing both failed.',
          );
        }
        console.error('School tenant database deletion failed:', error.code ?? error.message);
        throw new AuthError(
          'The school was deactivated, but its tenant database could not be deleted. Resolve the database issue and retry.',
          503,
          'SCHOOL_DATABASE_DELETE_FAILED',
        );
      }

      const deleted = await this.repository.finalizeSchoolDeletion(school, auditActor);
      if (!deleted) {
        throw new AuthError(
          'The tenant database was removed, but the platform school record could not be deleted. Retry the deletion.',
          500,
          'SCHOOL_RECORD_DELETE_FAILED',
        );
      }
      return { id: school.id, name: school.name, schoolCode: school.school_code };
    });
  }
}

export const superAdminService = new SuperAdminService();
