import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { AuthError } from '../../utils/authError.js';
import { SchoolManagementRepository } from './school-management.repository.js';

const DOMAIN_ERRORS = {
  CURRENT_SESSION_REQUIRED: [409, 'CURRENT_SESSION_REQUIRED'],
  INVALID_CLASS_SECTION: [400, 'INVALID_CLASS_SECTION'],
  SECTION_CAPACITY_REACHED: [409, 'SECTION_CAPACITY_REACHED'],
  SECTION_CAPACITY_BELOW_ENROLLMENT: [409, 'SECTION_CAPACITY_BELOW_ENROLLMENT'],
  STUDENT_NOT_ASSIGNABLE: [400, 'STUDENT_NOT_ASSIGNABLE'],
  INVALID_TEACHER_SUBJECT_ASSIGNMENT: [400, 'INVALID_TEACHER_SUBJECT_ASSIGNMENT'],
  ACADEMIC_SESSION_IN_USE: [409, 'ACADEMIC_SESSION_IN_USE'],
  CLASS_IN_USE: [409, 'CLASS_IN_USE'],
  SECTION_IN_USE: [409, 'SECTION_IN_USE'],
  INVALID_TIMETABLE_ASSIGNMENT: [400, 'INVALID_TIMETABLE_ASSIGNMENT'],
  TIMETABLE_SECTION_CONFLICT: [409, 'TIMETABLE_SECTION_CONFLICT'],
  TIMETABLE_TEACHER_CONFLICT: [409, 'TIMETABLE_TEACHER_CONFLICT'],
  TEACHER_SUBJECT_IN_USE: [409, 'TEACHER_SUBJECT_IN_USE'],
};

function actorDetails(actor) {
  return {
    userId: actor.user.scope === 'school' ? actor.user.id : null,
    ipAddress: actor.ipAddress ?? null,
  };
}

function requireRecord(record, entity) {
  if (!record) {
    throw new AuthError(`${entity} was not found.`, 404, 'RESOURCE_NOT_FOUND');
  }
  return record;
}

export class SchoolManagementService {
  constructor({
    repositoryFactory = (pool) => new SchoolManagementRepository({ pool }),
    bcryptRounds = env.auth.bcryptRounds,
  } = {}) {
    this.repositoryFactory = repositoryFactory;
    this.bcryptRounds = bcryptRounds;
  }

  repository(pool) {
    return this.repositoryFactory(pool);
  }

  async execute(operation) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AuthError) {
        throw error;
      }
      const domainError = DOMAIN_ERRORS[error.code];
      if (domainError) {
        throw new AuthError(error.message, domainError[0], domainError[1]);
      }
      if (error.code === '23505') {
        const duplicateEmail = [
          'users_email_lower_unique',
          'auth_identities_email_lower_unique',
        ].includes(error.constraint);
        throw new AuthError(
          duplicateEmail ? 'An account with this email already exists in this school.' : 'A record with these values already exists.',
          409,
          duplicateEmail ? 'EMAIL_ALREADY_EXISTS' : 'RECORD_ALREADY_EXISTS',
        );
      }
      if (error.code === '23503') {
        throw new AuthError('A referenced school record does not exist or is still in use.', 409, 'INVALID_REFERENCE');
      }
      if (error.code === '23514') {
        throw new AuthError('The supplied values violate a database constraint.', 400, 'INVALID_INPUT');
      }
      throw error;
    }
  }

  async listUsers(pool, role, filters) {
    return this.execute(() => this.repository(pool).listUsers(role, filters));
  }

  async getUser(pool, role, userId) {
    return requireRecord(
      await this.execute(() => this.repository(pool).getUser(role, userId)),
      role,
    );
  }

  async createPrincipal(pool, input, actor) {
    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    const { password, ...profile } = input;
    return this.execute(() => this.repository(pool).createPrincipal(
      { ...profile, passwordHash },
      actorDetails(actor),
    ));
  }

  async createTeacher(pool, input, actor) {
    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    const { password, ...profile } = input;
    return this.execute(() => this.repository(pool).createTeacher(
      { ...profile, passwordHash },
      actorDetails(actor),
    ));
  }

  async createStudent(pool, input, actor) {
    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    const { password, ...profile } = input;
    return this.execute(() => this.repository(pool).createStudent(
      { ...profile, passwordHash },
      actorDetails(actor),
    ));
  }

  async updateUser(pool, role, userId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateUser(
        role,
        userId,
        changes,
        actorDetails(actor),
      )),
      role,
    );
  }

  async setUserActive(pool, role, userId, isActive, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).setUserActive(
        role,
        userId,
        isActive,
        actorDetails(actor),
      )),
      role,
    );
  }

  async deleteUser(pool, role, userId, actor) {
    const result = await this.setUserActive(pool, role, userId, false, actor);
    return { id: result.id, isActive: result.isActive };
  }

  async getPrincipalPermissions(pool) {
    return this.execute(() => this.repository(pool).getPrincipalPermissions());
  }

  async updatePrincipalPermissions(pool, changes, actor) {
    return this.execute(() => this.repository(pool).updatePrincipalPermissions(
      changes,
      actorDetails(actor),
    ));
  }

  async listAcademicSessions(pool) {
    return this.execute(() => this.repository(pool).listAcademicSessions());
  }

  async createAcademicSession(pool, input, actor) {
    return this.execute(() => this.repository(pool).createAcademicSession(input, actorDetails(actor)));
  }

  async updateAcademicSession(pool, sessionId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateAcademicSession(
        sessionId,
        changes,
        actorDetails(actor),
      )),
      'Academic session',
    );
  }

  async setCurrentAcademicSession(pool, sessionId, isCurrent, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).setCurrentAcademicSession(
        sessionId,
        isCurrent,
        actorDetails(actor),
      )),
      'Academic session',
    );
  }

  async deleteAcademicSession(pool, sessionId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteAcademicSession(
        sessionId,
        actorDetails(actor),
      )),
      'Academic session',
    );
  }

  async listClasses(pool, filters) {
    return this.execute(() => this.repository(pool).listClasses(filters));
  }

  async createClass(pool, input, actor) {
    return this.execute(() => this.repository(pool).createClass(input, actorDetails(actor)));
  }

  async updateClass(pool, classId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateClass(classId, changes, actorDetails(actor))),
      'Class',
    );
  }

  async deleteClass(pool, classId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteClass(classId, actorDetails(actor))),
      'Class',
    );
  }

  async listSections(pool, filters) {
    return this.execute(() => this.repository(pool).listSections(filters));
  }

  async createSection(pool, input, actor) {
    return this.execute(() => this.repository(pool).createSection(input, actorDetails(actor)));
  }

  async updateSection(pool, sectionId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateSection(sectionId, changes, actorDetails(actor))),
      'Section',
    );
  }

  async deleteSection(pool, sectionId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteSection(sectionId, actorDetails(actor))),
      'Section',
    );
  }

  async listSubjects(pool, filters) {
    return this.execute(() => this.repository(pool).listSubjects(filters));
  }

  async createSubject(pool, input, actor) {
    return this.execute(() => this.repository(pool).createSubject(input, actorDetails(actor)));
  }

  async updateSubject(pool, subjectId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateSubject(subjectId, changes, actorDetails(actor))),
      'Subject',
    );
  }

  async deleteSubject(pool, subjectId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteSubject(subjectId, actorDetails(actor))),
      'Subject',
    );
  }

  async listTeacherSubjects(pool) {
    return this.execute(() => this.repository(pool).listTeacherSubjects());
  }

  async createTeacherSubject(pool, input, actor) {
    return this.execute(() => this.repository(pool).createTeacherSubject(input, actorDetails(actor)));
  }

  async deleteTeacherSubject(pool, assignmentId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteTeacherSubject(assignmentId, actorDetails(actor))),
      'Teacher-subject assignment',
    );
  }

  async listTimetableEntries(pool, filters) {
    return this.execute(() => this.repository(pool).listTimetableEntries(filters));
  }

  async createTimetableEntry(pool, input, actor) {
    return this.execute(() => this.repository(pool).createTimetableEntry(input, actorDetails(actor)));
  }

  async updateTimetableEntry(pool, timetableEntryId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateTimetableEntry(
        timetableEntryId,
        changes,
        actorDetails(actor),
      )),
      'Timetable entry',
    );
  }

  async deleteTimetableEntry(pool, timetableEntryId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteTimetableEntry(
        timetableEntryId,
        actorDetails(actor),
      )),
      'Timetable entry',
    );
  }

  async listEnrollments(pool, filters) {
    return this.execute(() => this.repository(pool).listEnrollments(filters));
  }

  async createEnrollment(pool, input, actor) {
    return this.execute(() => this.repository(pool).createEnrollment(input, actorDetails(actor)));
  }

  async updateEnrollment(pool, enrollmentId, changes, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateEnrollment(
        enrollmentId,
        changes,
        actorDetails(actor),
      )),
      'Enrollment',
    );
  }
}

export const schoolManagementService = new SchoolManagementService();
