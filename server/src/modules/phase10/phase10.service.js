import { AuthError } from '../../utils/authError.js';
import { Phase10Repository } from './phase10.repository.js';

const DOMAIN_ERRORS = {
  ANNOUNCEMENT_MUST_BE_UNPUBLISHED: [409, 'ANNOUNCEMENT_MUST_BE_UNPUBLISHED'],
  ANNOUNCEMENT_ALREADY_PUBLISHED: [409, 'ANNOUNCEMENT_ALREADY_PUBLISHED'],
  ANNOUNCEMENT_NOT_PUBLISHED: [409, 'ANNOUNCEMENT_NOT_PUBLISHED'],
  ANNOUNCEMENT_EXPIRED: [400, 'ANNOUNCEMENT_EXPIRED'],
};

function actorDetails(actor) {
  return { user: actor.user, ipAddress: actor.ipAddress ?? null };
}

function requireRecord(record, entity) {
  if (!record) throw new AuthError(`${entity} was not found.`, 404, 'RESOURCE_NOT_FOUND');
  return record;
}

export class Phase10Service {
  constructor({ repositoryFactory = (pool) => new Phase10Repository({ pool }) } = {}) {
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
        throw new AuthError('A referenced school record does not exist.', 400, 'INVALID_REFERENCE');
      }
      if (error.code === '23514') {
        throw new AuthError('The supplied values violate a database constraint.', 400, 'INVALID_INPUT');
      }
      throw error;
    }
  }

  async listAnnouncements(pool, filters, user) {
    return this.execute(async () => {
      const canManage = user.role === 'admin'
        || (user.role === 'principal' && (await this.repository(pool).getPrincipalPermissions()).manageAnnouncements);
      return this.repository(pool).listAnnouncements({
        ...filters,
        role: user.role,
        canManage,
      }).then((result) => ({ ...result, canManage }));
    });
  }

  async createAnnouncement(pool, input, actor) {
    return this.execute(() => this.repository(pool).createAnnouncement(input, actorDetails(actor)));
  }

  async updateAnnouncement(pool, id, input, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).updateAnnouncement(id, input, actorDetails(actor))),
      'Announcement',
    );
  }

  async deleteAnnouncement(pool, id, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).deleteAnnouncement(id, actorDetails(actor))),
      'Announcement',
    );
  }

  async publishAnnouncement(pool, id, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).publishAnnouncement(id, actorDetails(actor))),
      'Announcement',
    );
  }

  async unpublishAnnouncement(pool, id, actor) {
    return requireRecord(
      await this.execute(() => this.repository(pool).unpublishAnnouncement(id, actorDetails(actor))),
      'Announcement',
    );
  }

  async listNotifications(pool, userId, filters) {
    return this.execute(() => this.repository(pool).listNotifications(userId, {
      ...filters,
      unreadOnly: filters.unreadOnly === 'true',
    }));
  }

  async markNotificationRead(pool, notificationId, userId, read) {
    return requireRecord(
      await this.execute(() => this.repository(pool).markNotificationRead(notificationId, userId, read)),
      'Notification',
    );
  }

  async markAllNotificationsRead(pool, userId) {
    return this.execute(() => this.repository(pool).markAllNotificationsRead(userId));
  }

  async getSchoolSettings(pool) {
    return this.execute(() => this.repository(pool).getSchoolSettings());
  }

  async updateSchoolSettings(pool, input, actor) {
    return this.execute(() => this.repository(pool).updateSchoolSettings(input, actorDetails(actor)));
  }

  async reportOptions(pool) {
    return this.execute(() => this.repository(pool).reportOptions());
  }

  async overview(pool, user) {
    return this.execute(async () => {
      const repository = this.repository(pool);
      const permissions = user.role === 'admin' ? null : await repository.getPrincipalPermissions();
      return repository.overview({
        includeFinancials: user.role === 'admin' || Boolean(permissions?.manageFees),
      });
    });
  }

  async attendanceReport(pool, filters) {
    return this.execute(() => this.repository(pool).attendanceReport(filters));
  }

  async classReport(pool, filters) {
    return this.execute(() => this.repository(pool).classReport(filters));
  }

  async academicReport(pool, filters) {
    return this.execute(() => this.repository(pool).academicReport(filters));
  }

  async pendingFeesReport(pool, filters) {
    return this.execute(() => this.repository(pool).pendingFeesReport(filters));
  }

  async listAuditLogs(pool, filters) {
    return this.execute(() => this.repository(pool).listAuditLogs(filters));
  }
}

export const phase10Service = new Phase10Service();
