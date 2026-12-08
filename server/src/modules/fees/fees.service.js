import { AuthError } from '../../utils/authError.js';
import { FeesRepository } from './fees.repository.js';

const DOMAIN_ERRORS = {
  ACADEMIC_SESSION_NOT_FOUND: [404, 'ACADEMIC_SESSION_NOT_FOUND'],
  INVALID_FEE_CLASS: [400, 'INVALID_FEE_CLASS'],
  STUDENT_NOT_ENROLLED: [400, 'STUDENT_NOT_ENROLLED'],
  FEE_STRUCTURE_CLASS_MISMATCH: [400, 'FEE_STRUCTURE_CLASS_MISMATCH'],
  PAYMENT_EXCEEDS_BALANCE: [400, 'PAYMENT_EXCEEDS_BALANCE'],
};

function actorDetails(actor) {
  return { user: actor.user, ipAddress: actor.ipAddress ?? null };
}

function requireRecord(record, entity) {
  if (!record) throw new AuthError(`${entity} was not found.`, 404, 'RESOURCE_NOT_FOUND');
  return record;
}

export class FeesService {
  constructor({ repositoryFactory = (pool) => new FeesRepository({ pool }) } = {}) {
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

  async listStructures(pool, filters) {
    return this.execute(() => this.repository(pool).listStructures(filters));
  }

  async options(pool) {
    return this.execute(() => this.repository(pool).options());
  }

  async createStructure(pool, input, actor) {
    return this.execute(() => this.repository(pool).createStructure(input, actorDetails(actor)));
  }

  async updateStructure(pool, structureId, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateStructure(structureId, input, actorDetails(actor))),
      'Fee structure',
    );
  }

  async deleteStructure(pool, structureId, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteStructure(structureId, actorDetails(actor))),
      'Fee structure',
    );
  }

  async eligibleStudents(pool, filters) {
    return requireRecord(
      await this.execute(() => this.repository(pool).eligibleStudents(filters)),
      'Fee structure',
    );
  }

  async listFees(pool, filters) {
    return this.execute(() => this.repository(pool).listFees(filters));
  }

  async generateForStudent(pool, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).generateForStudent(input, actorDetails(actor))),
      'Fee structure',
    );
  }

  async generateBulk(pool, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).generateBulk(input, actorDetails(actor))),
      'Fee structure',
    );
  }

  async generateForClass(pool, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).generateForClass(input, actorDetails(actor))),
      'Fee structure',
    );
  }

  async recordPayment(pool, feeId, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).recordPayment(feeId, input, actorDetails(actor))),
      'Student fee',
    );
  }

  async paymentHistory(pool, feeId) {
    return requireRecord(
      await this.execute(() => this.repository(pool).paymentHistory(feeId)),
      'Student fee',
    );
  }

  async report(pool, filters) {
    return this.execute(() => this.repository(pool).report(filters));
  }
}

export const feesService = new FeesService();
