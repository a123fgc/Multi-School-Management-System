import { platformPool } from '../../database/platformPool.js';
import { tenantPoolManager, validateTenantSchemaName } from '../../database/tenantPoolManager.js';

function mapSchool(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    schoolCode: row.school_code,
    schemaName: validateTenantSchemaName(row.schema_name),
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
      `SELECT id, name, school_code, schema_name, is_active
       FROM schools
       WHERE lower(school_code) = lower($1)
       LIMIT 1`,
      [schoolCode.trim()],
    );
    return mapSchool(result.rows[0]);
  }

  async getSchoolById(schoolId) {
    const result = await this.platformPool.query(
      `SELECT id, name, school_code, schema_name, is_active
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
    return this.tenantPools.getPool(school.schemaName);
  }

  async findIdentityByEmail(email) {
    const result = await this.platformPool.query(
      `SELECT i.id, i.email, i.full_name, i.password_hash, i.role, i.scope,
              i.school_id, i.schema_name, i.is_active, s.school_code
       FROM auth_identities AS i
       LEFT JOIN schools AS s ON s.id = i.school_id
       WHERE lower(i.email) = lower($1)
         AND (i.scope = 'platform' OR s.is_active = true)
       LIMIT 1`,
      [email],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return mapAccount(row, row.scope === 'platform'
      ? { type: 'platform' }
      : { type: 'school', schoolId: row.school_id, schoolCode: row.school_code });
  }

  async getAccountById(_scope, userId) {
    const result = await this.platformPool.query(
      `SELECT i.id, i.email, i.full_name, i.password_hash, i.role, i.scope,
              i.school_id, i.schema_name, i.is_active, s.school_code
       FROM auth_identities AS i
       LEFT JOIN schools AS s ON s.id = i.school_id
       WHERE i.id = $1 AND (i.scope = 'platform' OR s.is_active = true)`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return mapAccount(row, row.scope === 'platform'
      ? { type: 'platform' }
      : { type: 'school', schoolId: row.school_id, schoolCode: row.school_code });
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
    const result = await this.platformPool.query(
      `UPDATE auth_identities
       SET last_login_at = now(), updated_at = now()
       WHERE id = $1 AND is_active = true
         AND (scope = 'platform' OR (
           school_id = $2 AND EXISTS (
             SELECT 1 FROM schools WHERE id = $2 AND is_active = true
           )
         ))`,
      [userId, scope.type === 'school' ? scope.schoolId : null],
    );
    return result.rowCount > 0;
  }

  async storeRefreshToken(_scope, token) {
    const result = await this.platformPool.query(
      `INSERT INTO auth_identity_refresh_tokens
         (user_id, token_hash, family_id, expires_at)
       SELECT id, $2, $3, $4 FROM auth_identities
       WHERE id = $1 AND is_active = true
         AND (scope = 'platform' OR EXISTS (
         SELECT 1 FROM schools AS s
         WHERE s.id = auth_identities.school_id AND s.is_active = true
         ))`,
      [token.userId, token.tokenHash, token.familyId, token.expiresAt],
    );
    return result.rowCount > 0;
  }

  async rotateRefreshToken(_scope, rotation) {
    return transaction(this.platformPool, async (client) => {
      const current = await client.query(
        `SELECT family_id, revoked_at
         FROM auth_identity_refresh_tokens
         WHERE token_hash = $1
           AND user_id = $2
           AND expires_at > now()
           AND EXISTS (
             SELECT 1 FROM auth_identities AS i
             LEFT JOIN schools AS s ON s.id = i.school_id
             WHERE i.id = $2 AND i.is_active = true
               AND (i.scope = 'platform' OR s.is_active = true)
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
          `UPDATE auth_identity_refresh_tokens
           SET revoked_at = COALESCE(revoked_at, now())
           WHERE family_id = $1 AND revoked_at IS NULL`,
          [familyId],
        );
        return false;
      }

      await client.query(
        `UPDATE auth_identity_refresh_tokens
         SET revoked_at = now(), replaced_by_hash = $2
         WHERE token_hash = $1`,
        [rotation.previousTokenHash, rotation.tokenHash],
      );
      await client.query(
        `INSERT INTO auth_identity_refresh_tokens
           (user_id, token_hash, family_id, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [rotation.userId, rotation.tokenHash, familyId, rotation.expiresAt],
      );
      return true;
    });
  }

  async revokeRefreshToken(_scope, userId, tokenHash) {
    const result = await this.platformPool.query(
      `UPDATE auth_identity_refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE user_id = $1 AND token_hash = $2`,
      [userId, tokenHash],
    );
    return result.rowCount > 0;
  }

  async updatePasswordAndRevokeRefreshTokens(_scope, userId, passwordHash) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `UPDATE auth_identities
         SET password_hash = $2, updated_at = now()
         WHERE id = $1 AND is_active = true`,
        [userId, passwordHash],
      );
      if (result.rowCount === 0) {
        return false;
      }

      await client.query(
        `UPDATE auth_identity_refresh_tokens
         SET revoked_at = COALESCE(revoked_at, now())
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return true;
    });
  }

  async createPasswordResetToken(_scope, reset) {
    await transaction(this.platformPool, async (client) => {
      await client.query(
        `DELETE FROM auth_identity_password_reset_tokens
         WHERE user_id = $1 AND used_at IS NULL`,
        [reset.userId],
      );
      await client.query(
        `INSERT INTO auth_identity_password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [reset.userId, reset.tokenHash, reset.expiresAt],
      );
    });
  }

  async deletePasswordResetToken(_scope, tokenHash) {
    await this.platformPool.query(
      'DELETE FROM auth_identity_password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL',
      [tokenHash],
    );
  }

  async consumePasswordReset(reset) {
    return transaction(this.platformPool, async (client) => {
      const token = await client.query(
        `SELECT user_id
         FROM auth_identity_password_reset_tokens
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
        `UPDATE auth_identities
         SET password_hash = $2, updated_at = now()
         WHERE id = $1 AND is_active = true
           AND (scope = 'platform' OR EXISTS (
             SELECT 1 FROM schools
             WHERE schools.id = auth_identities.school_id AND schools.is_active = true
           ))`,
        [userId, reset.passwordHash],
      );
      if (updated.rowCount === 0) {
        return false;
      }

      await client.query(
        `UPDATE auth_identity_password_reset_tokens SET used_at = now() WHERE token_hash = $1`,
        [reset.tokenHash],
      );
      await client.query(
        `UPDATE auth_identity_refresh_tokens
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
