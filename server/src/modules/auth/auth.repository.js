import { platformPool } from '../../database/platformPool.js';
import { tenantPoolManager, validateTenantDatabaseName } from '../../database/tenantPoolManager.js';

function mapSchool(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    schoolCode: row.school_code,
    databaseName: validateTenantDatabaseName(row.database_name),
    isActive: row.is_active,
  };
}

function mapAccount(row, scope) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    passwordHash: row.password_hash,
    role: row.role,
    isActive: row.is_active,
    scope,
  };
}

async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    try {
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          'Database transaction failed and could not be rolled back.',
        );
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

export class AuthRepository {
  constructor({
    platformDatabasePool = platformPool,
    tenantPools = tenantPoolManager,
  } = {}) {
    this.platformPool = platformDatabasePool;
    this.tenantPools = tenantPools;
  }

  async getSchoolByCode(schoolCode) {
    const result = await this.platformPool.query(
      `SELECT id, name, school_code, database_name, is_active
       FROM schools
       WHERE lower(school_code) = lower($1)
       LIMIT 1`,
      [schoolCode.trim()],
    );
    return mapSchool(result.rows[0]);
  }

  async getSchoolById(schoolId) {
    const result = await this.platformPool.query(
      `SELECT id, name, school_code, database_name, is_active
       FROM schools
       WHERE id = $1`,
      [schoolId],
    );
    return mapSchool(result.rows[0]);
  }

  async getPoolForSchool(school) {
    if (!school || !school.isActive) {
      return null;
    }
    return this.tenantPools.getPool(school.databaseName);
  }

  async findPlatformUserByEmail(email) {
    const result = await this.platformPool.query(
      `SELECT id, email, full_name, password_hash, role, is_active
       FROM platform_users
       WHERE lower(email) = lower($1)
       LIMIT 1`,
      [email],
    );
    return mapAccount(result.rows[0], { type: 'platform' });
  }

  async findSchoolUserByEmail(schoolCode, email) {
    const school = await this.getSchoolByCode(schoolCode);
    if (!school || !school.isActive) {
      return null;
    }

    const pool = await this.getPoolForSchool(school);
    const result = await pool.query(
      `SELECT id, email, full_name, password_hash, role, is_active
       FROM users
       WHERE lower(email) = lower($1)
       LIMIT 1`,
      [email],
    );
    return mapAccount(result.rows[0], {
      type: 'school',
      schoolId: school.id,
      schoolCode: school.schoolCode,
    });
  }

  async getAccountById(scope, userId) {
    if (scope.type === 'platform') {
      const result = await this.platformPool.query(
        `SELECT id, email, full_name, password_hash, role, is_active
         FROM platform_users
         WHERE id = $1`,
        [userId],
      );
      return mapAccount(result.rows[0], { type: 'platform' });
    }

    const school = await this.getSchoolById(scope.schoolId);
    if (!school || !school.isActive) {
      return null;
    }

    const pool = await this.getPoolForSchool(school);
    const result = await pool.query(
      `SELECT id, email, full_name, password_hash, role, is_active
       FROM users
       WHERE id = $1`,
      [userId],
    );
    return mapAccount(result.rows[0], {
      type: 'school',
      schoolId: school.id,
      schoolCode: school.schoolCode,
    });
  }

  async listAdminSchools(adminId) {
    const result = await this.platformPool.query(
      `SELECT s.id, s.name, s.school_code
       FROM schools AS s
       INNER JOIN school_admins AS sa ON sa.school_id = s.id
       WHERE sa.admin_id = $1 AND s.is_active = true
       ORDER BY s.name`,
      [adminId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      schoolCode: row.school_code,
    }));
  }

  async isAdminAssignedToSchool(adminId, schoolId) {
    const result = await this.platformPool.query(
      'SELECT 1 FROM school_admins WHERE admin_id = $1 AND school_id = $2',
      [adminId, schoolId],
    );
    return result.rowCount > 0;
  }

  async updateLastLogin(scope, userId) {
    const pool = scope.type === 'platform'
      ? this.platformPool
      : await this.getPoolForSchool(await this.getSchoolById(scope.schoolId));
    if (!pool) {
      return false;
    }

    const table = scope.type === 'platform' ? 'platform_users' : 'users';
    const result = await pool.query(
      `UPDATE ${table}
       SET last_login_at = now(), updated_at = now()
       WHERE id = $1 AND is_active = true`,
      [userId],
    );
    return result.rowCount > 0;
  }

  async storeRefreshToken(scope, token) {
    const pool = await this.getPoolForScope(scope);
    const userTable = scope.type === 'platform' ? 'platform_users' : 'users';
    const result = await pool.query(
      `INSERT INTO auth_refresh_tokens
         (user_id, token_hash, family_id, expires_at)
       SELECT id, $2, $3, $4 FROM ${userTable}
       WHERE id = $1 AND is_active = true`,
      [token.userId, token.tokenHash, token.familyId, token.expiresAt],
    );
    return result.rowCount > 0;
  }

  async rotateRefreshToken(scope, rotation) {
    const pool = await this.getPoolForScope(scope);
    const userTable = scope.type === 'platform' ? 'platform_users' : 'users';
    return transaction(pool, async (client) => {
      const current = await client.query(
        `SELECT family_id, revoked_at
         FROM auth_refresh_tokens
         WHERE token_hash = $1
           AND user_id = $2
           AND expires_at > now()
           AND EXISTS (
             SELECT 1 FROM ${userTable}
             WHERE id = $2 AND is_active = true
           )
         FOR UPDATE`,
        [rotation.previousTokenHash, rotation.userId],
      );
      if (current.rowCount === 0) {
        return false;
      }

      const familyId = current.rows[0].family_id;
      if (current.rows[0].revoked_at) {
        await client.query(
          `UPDATE auth_refresh_tokens
           SET revoked_at = COALESCE(revoked_at, now())
           WHERE family_id = $1 AND revoked_at IS NULL`,
          [familyId],
        );
        return false;
      }

      await client.query(
        `UPDATE auth_refresh_tokens
         SET revoked_at = now(), replaced_by_hash = $2
         WHERE token_hash = $1`,
        [rotation.previousTokenHash, rotation.tokenHash],
      );
      await client.query(
        `INSERT INTO auth_refresh_tokens
           (user_id, token_hash, family_id, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [rotation.userId, rotation.tokenHash, familyId, rotation.expiresAt],
      );
      return true;
    });
  }

  async revokeRefreshToken(scope, userId, tokenHash) {
    const pool = await this.getPoolForScope(scope);
    const result = await pool.query(
      `UPDATE auth_refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE user_id = $1 AND token_hash = $2`,
      [userId, tokenHash],
    );
    return result.rowCount > 0;
  }

  async updatePasswordAndRevokeRefreshTokens(scope, userId, passwordHash) {
    const pool = await this.getPoolForScope(scope);
    const userTable = scope.type === 'platform' ? 'platform_users' : 'users';
    return transaction(pool, async (client) => {
      const result = await client.query(
        `UPDATE ${userTable}
         SET password_hash = $2, updated_at = now()
         WHERE id = $1 AND is_active = true`,
        [userId, passwordHash],
      );
      if (result.rowCount === 0) {
        return false;
      }

      await client.query(
        `UPDATE auth_refresh_tokens
         SET revoked_at = COALESCE(revoked_at, now())
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return true;
    });
  }

  async createPasswordResetToken(scope, reset) {
    const pool = await this.getPoolForScope(scope);
    await transaction(pool, async (client) => {
      await client.query(
        `DELETE FROM password_reset_tokens
         WHERE user_id = $1 AND used_at IS NULL`,
        [reset.userId],
      );
      await client.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [reset.userId, reset.tokenHash, reset.expiresAt],
      );
    });
  }

  async deletePasswordResetToken(scope, tokenHash) {
    const pool = await this.getPoolForScope(scope);
    await pool.query(
      'DELETE FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL',
      [tokenHash],
    );
  }

  async consumePasswordReset(scope, reset) {
    const pool = await this.getPoolForScope(scope);
    const userTable = scope.type === 'platform' ? 'platform_users' : 'users';
    return transaction(pool, async (client) => {
      const token = await client.query(
        `SELECT user_id
         FROM password_reset_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > now()
         FOR UPDATE`,
        [reset.tokenHash],
      );
      if (token.rowCount === 0) {
        return false;
      }

      const userId = token.rows[0].user_id;
      const updated = await client.query(
        `UPDATE ${userTable}
         SET password_hash = $2, updated_at = now()
         WHERE id = $1 AND is_active = true`,
        [userId, reset.passwordHash],
      );
      if (updated.rowCount === 0) {
        return false;
      }

      await client.query(
        `UPDATE password_reset_tokens SET used_at = now() WHERE token_hash = $1`,
        [reset.tokenHash],
      );
      await client.query(
        `UPDATE auth_refresh_tokens
         SET revoked_at = COALESCE(revoked_at, now())
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return true;
    });
  }

  async getPoolForScope(scope) {
    if (scope.type === 'platform') {
      return this.platformPool;
    }
    if (scope.type !== 'school' || !scope.schoolId) {
      throw new Error('Invalid authentication database scope.');
    }

    const school = await this.getSchoolById(scope.schoolId);
    const pool = await this.getPoolForSchool(school);
    if (!pool) {
      throw new Error('The school database is unavailable or the school is inactive.');
    }
    return pool;
  }
}

export const authRepository = new AuthRepository();
