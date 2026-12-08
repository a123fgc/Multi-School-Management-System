import { AuthError } from '../../utils/authError.js';
import { ClassroomRepository } from './classroom.repository.js';

const DOMAIN_ERRORS = {
  TEACHER_NOT_ASSIGNED: [403, 'TEACHER_NOT_ASSIGNED'],
  STUDENT_NOT_IN_SECTION: [400, 'STUDENT_NOT_IN_SECTION'],
  TEACHER_NOT_FOUND: [400, 'TEACHER_NOT_FOUND'],
  INVALID_HOMEWORK_ASSIGNMENT: [400, 'INVALID_HOMEWORK_ASSIGNMENT'],
  TEACHER_REQUIRED: [400, 'TEACHER_REQUIRED'],
  HOMEWORK_NOT_OWNED: [403, 'HOMEWORK_NOT_OWNED'],
  INVALID_EXAM_CLASS: [400, 'INVALID_EXAM_CLASS'],
  EXAM_NOT_OWNED: [403, 'EXAM_NOT_OWNED'],
  EXAM_MAXIMUM_BELOW_MARKS: [409, 'EXAM_MAXIMUM_BELOW_MARKS'],
  EXAM_HAS_MARKS: [409, 'EXAM_HAS_MARKS'],
  MARKS_EXCEED_MAXIMUM: [400, 'MARKS_EXCEED_MAXIMUM'],
  STUDENT_NOT_IN_EXAM: [400, 'STUDENT_NOT_IN_EXAM'],
  STUDENT_REQUIRED: [400, 'STUDENT_REQUIRED'],
};

function actorDetails(actor) {
  return {
    user: actor.user,
    ipAddress: actor.ipAddress ?? null,
  };
}

function requireRecord(record, entity) {
  if (!record) throw new AuthError(`${entity} was not found.`, 404, 'RESOURCE_NOT_FOUND');
  return record;
}

export class ClassroomService {
  constructor({ repositoryFactory = (pool) => new ClassroomRepository({ pool }) } = {}) {
    this.repositoryFactory = repositoryFactory;
  }

  repository(pool) {
    return this.repositoryFactory(pool);
  }

  async execute(operation) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AuthError) throw error;
      const domain = DOMAIN_ERRORS[error.code];
      if (domain) throw new AuthError(error.message, domain[0], domain[1]);
      if (error.code === '23505') {
        throw new AuthError('A record with these values already exists.', 409, 'RECORD_ALREADY_EXISTS');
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

  async listAssignments(pool, actor) {
    return this.execute(() => this.repository(pool).listAssignments(actor));
  }

  async listStudents(pool, filters) {
    return this.execute(() => this.repository(pool).listStudents(filters));
  }

  async listAttendance(pool, filters, actor) {
    return this.execute(() => this.repository(pool).listAttendance(filters, actor));
  }

  async getAttendanceSheet(pool, filters, actor) {
    return this.execute(() => this.repository(pool).getAttendanceSheet(filters, actor));
  }

  async saveAttendanceSheet(pool, input, actor) {
    return this.execute(() => this.repository(pool).saveAttendanceSheet(input, actorDetails(actor)));
  }

  async listTeacherAttendance(pool, filters, actor) {
    return this.execute(() => this.repository(pool).listTeacherAttendance(filters, actor));
  }

  async getTeacherAttendanceSheet(pool, date) {
    return this.execute(() => this.repository(pool).getTeacherAttendanceSheet(date));
  }

  async saveTeacherAttendanceSheet(pool, input, actor) {
    return this.execute(() => this.repository(pool).saveTeacherAttendanceSheet(input, actorDetails(actor)));
  }

  async listHomework(pool, filters, actor) {
    return this.execute(() => this.repository(pool).listHomework(filters, actor));
  }

  async createHomework(pool, input, actor) {
    return this.execute(() => this.repository(pool).createHomework(input, actorDetails(actor)));
  }

  async updateHomework(pool, homeworkId, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateHomework(homeworkId, input, actorDetails(actor))),
      'Homework',
    );
  }

  async deleteHomework(pool, homeworkId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteHomework(homeworkId, actorDetails(actor))),
      'Homework',
    );
  }

  async listExams(pool, filters, actor) {
    return this.execute(() => this.repository(pool).listExams(filters, actor));
  }

  async createExam(pool, input, actor) {
    return this.execute(() => this.repository(pool).createExam(input, actorDetails(actor)));
  }

  async updateExam(pool, examId, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateExam(examId, input, actorDetails(actor))),
      'Exam',
    );
  }

  async deleteExam(pool, examId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteExam(examId, actorDetails(actor))),
      'Exam',
    );
  }

  async getMarksSheet(pool, examId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).getMarksSheet(examId, actor)),
      'Exam',
    );
  }

  async saveMarksSheet(pool, examId, records, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).saveMarksSheet(examId, records, actorDetails(actor))),
      'Exam',
    );
  }

  async listResults(pool, filters, actor) {
    return this.execute(() => this.repository(pool).listResults(filters, actor));
  }

  async getDashboard(pool, actor) {
    return this.execute(() => this.repository(pool).getDashboard(actor));
  }
}

export const classroomService = new ClassroomService();
