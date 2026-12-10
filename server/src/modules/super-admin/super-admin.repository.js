import { migrationPool, platformPool } from '../../database/platformPool.js';
import { tenantPoolManager, validateTenantSchemaName } from '../../database/tenantPoolManager.js';

function mapAdmin(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    schoolCount: Number(row.school_count ?? 0),
  };
}

function mapSchool(row) {
  return {
    id: row.id,
    name: row.name,
    schoolCode: row.school_code,
    address: row.address,
    phone: row.phone,
    email: row.email,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    adminCount: Number(row.admin_count ?? 0),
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
          'Platform management transaction failed and could not be rolled back.',
        );
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

async function writeAudit(client, {
  actorId,
  schoolId = null,
  action,
  resourceType,
  resourceId = null,
  details = {},
  ipAddress = null,
}) {
  await client.query(
    `INSERT INTO platform_audit_logs
       (actor_id, school_id, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [actorId, schoolId, action, resourceType, resourceId, JSON.stringify(details), ipAddress],
  );
}

export class SuperAdminRepository {
  constructor({
    platformDatabasePool = platformPool,
    administrationPool = migrationPool,
    tenantPools = tenantPoolManager,
  } = {}) {
    this.platformPool = platformDatabasePool;
    this.administrationPool = administrationPool;
    this.tenantPools = tenantPools;
  }

  async getDashboard() {
    const [statsResult, registrationsResult, recentSchoolsResult, recentActivityResult] = await Promise.all([
      this.platformPool.query(
        `SELECT
           (SELECT count(*)::int FROM schools) AS total_schools,
           (SELECT count(*)::int FROM schools WHERE is_active = true) AS active_schools,
           (SELECT count(*)::int FROM schools WHERE is_active = false) AS inactive_schools,
           (SELECT count(*)::int FROM platform_users WHERE role = 'admin') AS total_admins,
           (SELECT count(*)::int FROM platform_users WHERE role = 'admin' AND is_active = true) AS active_admins,
           (SELECT count(*)::int FROM school_admins) AS total_assignments,
           (SELECT max_schools FROM platform_settings WHERE id = true) AS max_schools`,
      ),
      this.platformPool.query(
        `SELECT to_char(months.month_start, 'YYYY-MM') AS month,
                to_char(months.month_start, 'Mon') AS label,
                count(s.id)::int AS count
         FROM generate_series(
           date_trunc('month', now()) - interval '11 months',
           date_trunc('month', now()),
           interval '1 month'
         ) AS months(month_start)
         LEFT JOIN schools AS s
           ON date_trunc('month', s.created_at) = months.month_start
         GROUP BY months.month_start
         ORDER BY months.month_start`,
      ),
      this.platformPool.query(
        `SELECT s.id, s.name, s.school_code, s.is_active, s.created_at,
                count(sa.admin_id)::int AS admin_count
         FROM schools AS s
         LEFT JOIN school_admins AS sa ON sa.school_id = s.id
         GROUP BY s.id
         ORDER BY s.created_at DESC
         LIMIT 6`,
      ),
      this.platformPool.query(
        `SELECT l.id, l.action, l.resource_type, l.resource_id, l.details,
                l.created_at, u.full_name AS actor_name, s.name AS school_name
         FROM platform_audit_logs AS l
         LEFT JOIN platform_users AS u ON u.id = l.actor_id
         LEFT JOIN schools AS s ON s.id = l.school_id
         ORDER BY l.created_at DESC
         LIMIT 8`,
      ),
    ]);

    const stats = statsResult.rows[0];
    return {
      stats: {
        totalSchools: stats.total_schools,
        activeSchools: stats.active_schools,
        inactiveSchools: stats.inactive_schools,
        totalAdmins: stats.total_admins,
        activeAdmins: stats.active_admins,
        totalAssignments: stats.total_assignments,
        maxSchools: stats.max_schools,
      },
      schoolRegistrations: registrationsResult.rows,
      recentSchools: recentSchoolsResult.rows.map(mapSchool),
      recentActivity: recentActivityResult.rows,
    };
  }

  async listAdmins({ page, pageSize, q, status }) {
    const activeFilter = status === 'all' ? null : status === 'active';
    const values = [q || null, activeFilter, pageSize, (page - 1) * pageSize];
    const [itemsResult, countResult] = await Promise.all([
      this.platformPool.query(
        `SELECT u.id, u.email, u.full_name, u.is_active, u.last_login_at,
                u.created_at, u.updated_at, count(sa.school_id)::int AS school_count
         FROM platform_users AS u
         LEFT JOIN school_admins AS sa ON sa.admin_id = u.id
         WHERE u.role = 'admin'
           AND ($1::text IS NULL OR u.email ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR u.is_active = $2)
         GROUP BY u.id
         ORDER BY u.created_at DESC
         LIMIT $3 OFFSET $4`,
        values,
      ),
      this.platformPool.query(
        `SELECT count(*)::int AS total
         FROM platform_users
         WHERE role = 'admin'
           AND ($1::text IS NULL OR email ILIKE '%' || $1 || '%' OR full_name ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR is_active = $2)`,
        [q || null, activeFilter],
      ),
    ]);
    return {
      items: itemsResult.rows.map(mapAdmin),
      total: countResult.rows[0].total,
      page,
      pageSize,
    };
  }

  async getAdmin(adminId) {
    const result = await this.platformPool.query(
      `SELECT u.id, u.email, u.full_name, u.is_active, u.last_login_at,
              u.created_at, u.updated_at, count(sa.school_id)::int AS school_count
       FROM platform_users AS u
       LEFT JOIN school_admins AS sa ON sa.admin_id = u.id
       WHERE u.id = $1 AND u.role = 'admin'
       GROUP BY u.id`,
      [adminId],
    );
    if (!result.rows[0]) {
      return null;
    }
    const admin = mapAdmin(result.rows[0]);
    const schools = await this.platformPool.query(
      `SELECT s.id, s.name, s.school_code, s.is_active
       FROM school_admins AS sa
       INNER JOIN schools AS s ON s.id = sa.school_id
       WHERE sa.admin_id = $1
       ORDER BY s.name`,
      [adminId],
    );
    return { ...admin, schools: schools.rows };
  }

  async createAdmin({ email, fullName, passwordHash }, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `INSERT INTO platform_users (email, full_name, password_hash, role)
         VALUES ($1, $2, $3, 'admin')
         RETURNING id, email, full_name, is_active, last_login_at, created_at, updated_at`,
        [email, fullName, passwordHash],
      );
      const admin = mapAdmin(result.rows[0]);
      await writeAudit(client, {
        ...actor,
        action: 'admin.created',
        resourceType: 'admin',
        resourceId: admin.id,
        details: { email: admin.email },
      });
      return admin;
    });
  }

  async updateAdmin(adminId, changes, actor) {
    return transaction(this.platformPool, async (client) => {
      const current = await client.query(
        `SELECT id, email, full_name FROM platform_users
         WHERE id = $1 AND role = 'admin' FOR UPDATE`,
        [adminId],
      );
      if (!current.rows[0]) {
        return null;
      }
      const result = await client.query(
        `UPDATE platform_users
         SET email = COALESCE($2, email),
             full_name = COALESCE($3, full_name),
             updated_at = now()
         WHERE id = $1
         RETURNING id, email, full_name, is_active, last_login_at, created_at, updated_at`,
        [adminId, changes.email ?? null, changes.fullName ?? null],
      );
      const admin = mapAdmin(result.rows[0]);
      await writeAudit(client, {
        ...actor,
        action: 'admin.updated',
        resourceType: 'admin',
        resourceId: admin.id,
        details: {
          changedFields: Object.keys(changes),
          email: admin.email,
        },
      });
      return admin;
    });
  }

  async setAdminActive(adminId, isActive, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `UPDATE platform_users
         SET is_active = $2, updated_at = now()
         WHERE id = $1 AND role = 'admin'
         RETURNING id, email, full_name, is_active, last_login_at, created_at, updated_at`,
        [adminId, isActive],
      );
      if (!result.rows[0]) {
        return null;
      }
      const admin = mapAdmin(result.rows[0]);
      await writeAudit(client, {
        ...actor,
        action: isActive ? 'admin.activated' : 'admin.deactivated',
        resourceType: 'admin',
        resourceId: admin.id,
        details: { email: admin.email },
      });
      return admin;
    });
  }

  async deleteAdmin(adminId, confirmationEmail, actor) {
    return transaction(this.platformPool, async (client) => {
      const current = await client.query(
        `SELECT id, email, full_name FROM platform_users
         WHERE id = $1 AND role = 'admin' FOR UPDATE`,
        [adminId],
      );
      if (!current.rows[0]) {
        return false;
      }
      if (current.rows[0].email.toLowerCase() !== confirmationEmail.toLowerCase()) {
        return { confirmationMismatch: true };
      }
      await writeAudit(client, {
        ...actor,
        action: 'admin.deleted',
        resourceType: 'admin',
        resourceId: adminId,
        details: { email: current.rows[0].email },
      });
      await client.query(
        'DELETE FROM platform_users WHERE id = $1 AND role = $2',
        [adminId, 'admin'],
      );
      return true;
    });
  }

  async listSchools({ page, pageSize, q, status }) {
    const activeFilter = status === 'all' ? null : status === 'active';
    const values = [q || null, activeFilter, pageSize, (page - 1) * pageSize];
    const [itemsResult, countResult] = await Promise.all([
      this.platformPool.query(
        `SELECT s.id, s.name, s.school_code, s.address, s.phone, s.email,
                s.is_active, s.created_at, s.updated_at,
                count(sa.admin_id)::int AS admin_count
         FROM schools AS s
         LEFT JOIN school_admins AS sa ON sa.school_id = s.id
         WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%' OR s.school_code ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR s.is_active = $2)
         GROUP BY s.id
         ORDER BY s.created_at DESC
         LIMIT $3 OFFSET $4`,
        values,
      ),
      this.platformPool.query(
        `SELECT count(*)::int AS total
         FROM schools
         WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR school_code ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR is_active = $2)`,
        [q || null, activeFilter],
      ),
    ]);
    return {
      items: itemsResult.rows.map(mapSchool),
      total: countResult.rows[0].total,
      page,
      pageSize,
    };
  }

  async schoolCodeExists(schoolCode) {
    const result = await this.platformPool.query(
      'SELECT 1 FROM schools WHERE lower(school_code) = lower($1)',
      [schoolCode],
    );
    return result.rowCount > 0;
  }

  async createSchool(input, actor) {
    return transaction(this.platformPool, async (client) => {
      const admin = await client.query(
        `SELECT id FROM platform_users
         WHERE id = $1 AND role = 'admin' AND is_active = true
         FOR KEY SHARE`,
        [input.adminId],
      );
      if (!admin.rows[0]) {
        return { invalidAdmin: true };
      }

      const result = await client.query(
        `INSERT INTO schools (name, school_code, schema_name, address, phone, email)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name, school_code, address, phone, email,
                   is_active, created_at, updated_at`,
        [
          input.name,
          input.schoolCode,
          input.schemaName,
          input.address ?? null,
          input.phone ?? null,
          input.email ?? null,
        ],
      );
      const school = mapSchool(result.rows[0]);
      await client.query(
        `INSERT INTO school_admins (school_id, admin_id, assigned_by)
         VALUES ($1, $2, $3)`,
        [school.id, input.adminId, actor.actorId],
      );
      await writeAudit(client, {
        ...actor,
        schoolId: school.id,
        action: 'school.created',
        resourceType: 'school',
        resourceId: school.id,
        details: {
          name: school.name,
          schoolCode: school.schoolCode,
          adminId: input.adminId,
          principalCreated: input.principalCreated,
        },
      });
      return { ...school, adminId: input.adminId, adminCount: 1 };
    });
  }

  async removeProvisionedSchool(schoolId, actor, cause) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        'DELETE FROM schools WHERE id = $1 RETURNING id, name, school_code',
        [schoolId],
      );
      if (!result.rows[0]) {
        return false;
      }
      await writeAudit(client, {
        ...actor,
        action: 'school.provisioning_failed',
        resourceType: 'school',
        resourceId: schoolId,
        details: {
          name: result.rows[0].name,
          schoolCode: result.rows[0].school_code,
          errorCode: cause.code ?? 'PROVISIONING_FAILED',
        },
      });
      return true;
    });
  }

  async createInitialPrincipal(tenantPool, principal) {
    return transaction(tenantPool, async (client) => {
      const result = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'principal')
         RETURNING id, email, full_name, role`,
        [principal.email, principal.passwordHash, principal.fullName],
      );
      await client.query(
        `INSERT INTO principal_profiles (user_id, phone)
         VALUES ($1, $2)`,
        [result.rows[0].id, principal.phone ?? null],
      );
      return {
        id: result.rows[0].id,
        email: result.rows[0].email,
        fullName: result.rows[0].full_name,
        role: result.rows[0].role,
      };
    });
  }

  async withTenantProvisioningLock(databaseName, operation) {
    const safeName = validateTenantSchemaName(databaseName);
    const client = await this.administrationPool.connect();
    const lockKey = `school-management:tenant-provisioning:${safeName}`;
    let lockAcquired = false;
    try {
      await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
      lockAcquired = true;
      return await operation(client);
    } finally {
      try {
        if (lockAcquired) {
          await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]);
        }
      } finally {
        client.release();
      }
    }
  }

  async setSchoolActive(schoolId, isActive, actor) {
    return this.withSchoolDeletionLock(schoolId, () => transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `UPDATE schools
         SET is_active = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, name, school_code, address, phone, email, is_active, created_at, updated_at`,
        [schoolId, isActive],
      );
      if (!result.rows[0]) {
        return null;
      }
      const school = mapSchool(result.rows[0]);
      await writeAudit(client, {
        ...actor,
        schoolId,
        action: isActive ? 'school.activated' : 'school.deactivated',
        resourceType: 'school',
        resourceId: school.id,
        details: { name: school.name, schoolCode: school.schoolCode },
      });
      return school;
    }));
  }

  async listAssignments({ page, pageSize, q, status }) {
    const activeFilter = status === 'all' ? null : status === 'active';
    const values = [q || null, activeFilter, pageSize, (page - 1) * pageSize];
    const [itemsResult, countResult] = await Promise.all([
      this.platformPool.query(
        `SELECT sa.school_id, sa.admin_id, sa.assigned_at, sa.assigned_by,
                s.name AS school_name, s.school_code, s.is_active AS school_active,
                u.full_name AS admin_name, u.email AS admin_email, u.is_active AS admin_active
         FROM school_admins AS sa
         INNER JOIN schools AS s ON s.id = sa.school_id
         INNER JOIN platform_users AS u ON u.id = sa.admin_id
         WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%' OR s.school_code ILIKE '%' || $1 || '%'
                OR u.email ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR
             ($2 = true AND s.is_active = true AND u.is_active = true) OR
             ($2 = false AND (s.is_active = false OR u.is_active = false)))
         ORDER BY sa.assigned_at DESC
         LIMIT $3 OFFSET $4`,
        values,
      ),
      this.platformPool.query(
        `SELECT count(*)::int AS total
         FROM school_admins AS sa
         INNER JOIN schools AS s ON s.id = sa.school_id
         INNER JOIN platform_users AS u ON u.id = sa.admin_id
         WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%' OR s.school_code ILIKE '%' || $1 || '%'
                OR u.email ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%')
           AND ($2::boolean IS NULL OR
             ($2 = true AND s.is_active = true AND u.is_active = true) OR
             ($2 = false AND (s.is_active = false OR u.is_active = false)))`,
        [q || null, activeFilter],
      ),
    ]);
    return {
      items: itemsResult.rows.map((row) => ({
        ...row,
        id: `${row.school_id}:${row.admin_id}`,
      })),
      total: countResult.rows[0].total,
      page,
      pageSize,
    };
  }

  async createAssignment({ adminId, schoolId }, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `INSERT INTO school_admins (school_id, admin_id, assigned_by)
         SELECT s.id, u.id, $3
         FROM schools AS s
         CROSS JOIN platform_users AS u
         WHERE s.id = $1 AND s.is_active = true
           AND u.id = $2 AND u.role = 'admin' AND u.is_active = true
         ON CONFLICT (school_id, admin_id) DO NOTHING
         RETURNING school_id, admin_id, assigned_at, assigned_by`,
        [schoolId, adminId, actor.actorId],
      );
      if (!result.rows[0]) {
        const existing = await client.query(
          `SELECT 1 FROM school_admins WHERE school_id = $1 AND admin_id = $2`,
          [schoolId, adminId],
        );
        if (existing.rowCount > 0) {
          return { conflict: true };
        }
        return null;
      }
      await writeAudit(client, {
        ...actor,
        schoolId,
        action: 'school.admin_assigned',
        resourceType: 'school_admin_assignment',
        resourceId: `${schoolId}:${adminId}`,
        details: { adminId, schoolId },
      });
      return result.rows[0];
    });
  }

  async deleteAssignment({ adminId, schoolId }, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `DELETE FROM school_admins WHERE school_id = $1 AND admin_id = $2
         RETURNING school_id, admin_id`,
        [schoolId, adminId],
      );
      if (!result.rows[0]) {
        return false;
      }
      await writeAudit(client, {
        ...actor,
        schoolId,
        action: 'school.admin_unassigned',
        resourceType: 'school_admin_assignment',
        resourceId: `${schoolId}:${adminId}`,
        details: { adminId, schoolId },
      });
      return true;
    });
  }

  async getSettings() {
    const result = await this.platformPool.query(
      `SELECT settings.max_schools, settings.updated_at, users.full_name AS updated_by,
              (SELECT count(*)::int FROM schools) AS school_count
       FROM platform_settings AS settings
       LEFT JOIN platform_users AS users ON users.id = settings.updated_by
       WHERE settings.id = true`,
    );
    const row = result.rows[0];
    return row && {
      maxSchools: row.max_schools,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
      schoolCount: row.school_count,
    };
  }

  async updateSettings(maxSchools, actor) {
    return transaction(this.platformPool, async (client) => {
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext('school-management:platform:school-limit'))`,
      );
      const count = await client.query('SELECT count(*)::int AS total FROM schools');
      if (maxSchools < count.rows[0].total) {
        return { limitExceeded: true, schoolCount: count.rows[0].total };
      }
      const result = await client.query(
        `UPDATE platform_settings
         SET max_schools = $1, updated_by = $2, updated_at = now()
         WHERE id = true
         RETURNING max_schools, updated_at`,
        [maxSchools, actor.actorId],
      );
      await writeAudit(client, {
        ...actor,
        action: 'platform.max_schools_updated',
        resourceType: 'platform_settings',
        resourceId: 'max_schools',
        details: { maxSchools },
      });
      return {
        maxSchools: result.rows[0].max_schools,
        updatedAt: result.rows[0].updated_at,
        schoolCount: count.rows[0].total,
      };
    });
  }

  async listAuditLogs({ page, pageSize, q, action, resourceType }) {
    const values = [q || null, action || null, resourceType || null, pageSize, (page - 1) * pageSize];
    const [itemsResult, countResult] = await Promise.all([
      this.platformPool.query(
        `SELECT l.id, l.actor_id, l.school_id, l.action, l.resource_type, l.resource_id,
                l.details, l.ip_address, l.created_at, u.full_name AS actor_name,
                s.name AS school_name
         FROM platform_audit_logs AS l
         LEFT JOIN platform_users AS u ON u.id = l.actor_id
         LEFT JOIN schools AS s ON s.id = l.school_id
         WHERE ($1::text IS NULL OR l.action ILIKE '%' || $1 || '%'
                OR l.resource_type ILIKE '%' || $1 || '%'
                OR l.resource_id ILIKE '%' || $1 || '%'
                OR u.full_name ILIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR l.action = $2)
           AND ($3::text IS NULL OR l.resource_type = $3)
         ORDER BY l.created_at DESC
         LIMIT $4 OFFSET $5`,
        values,
      ),
      this.platformPool.query(
        `SELECT count(*)::int AS total
         FROM platform_audit_logs AS l
         LEFT JOIN platform_users AS u ON u.id = l.actor_id
         WHERE ($1::text IS NULL OR l.action ILIKE '%' || $1 || '%'
                OR l.resource_type ILIKE '%' || $1 || '%'
                OR l.resource_id ILIKE '%' || $1 || '%'
                OR u.full_name ILIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR l.action = $2)
           AND ($3::text IS NULL OR l.resource_type = $3)`,
        [q || null, action || null, resourceType || null],
      ),
    ]);
    return {
      items: itemsResult.rows,
      total: countResult.rows[0].total,
      page,
      pageSize,
    };
  }

  async withSchoolDeletionLock(schoolId, operation) {
    const client = await this.administrationPool.connect();
    const lockKey = `school-management:school-deletion:${schoolId}`;
    let lockAcquired = false;
    try {
      await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
      lockAcquired = true;
      return await operation(client);
    } finally {
      try {
        if (lockAcquired) {
          await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]);
        }
      } finally {
        client.release();
      }
    }
  }

  async getSchoolForDeletion(schoolId) {
    const result = await this.platformPool.query(
      `SELECT id, name, school_code, schema_name
       FROM schools WHERE id = $1`,
      [schoolId],
    );
    const school = result.rows[0];
    if (!school) {
      return null;
    }
    return { ...school, schema_name: validateTenantSchemaName(school.schema_name) };
  }

  async markSchoolForDeletion(school, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `UPDATE schools SET is_active = false, updated_at = now()
         WHERE id = $1
         RETURNING id`,
        [school.id],
      );
      if (!result.rows[0]) {
        return false;
      }
      await writeAudit(client, {
        ...actor,
        schoolId: school.id,
        action: 'school.deletion_started',
        resourceType: 'school',
        resourceId: school.id,
        details: { name: school.name, schoolCode: school.school_code },
      });
      return true;
    });
  }

  async dropSchoolDatabase(databaseName, administrationClient) {
    const safeName = validateTenantSchemaName(databaseName);
    await this.tenantPools.evictPool(safeName);
    const escapedName = `"${safeName.replace(/"/g, '""')}"`;
    await administrationClient.query(`DROP SCHEMA IF EXISTS ${escapedName} CASCADE`);
  }

  async logSchoolDeletionFailure(school, actor, errorCode) {
    await this.platformPool.query(
      `INSERT INTO platform_audit_logs
         (actor_id, school_id, action, resource_type, resource_id, details, ip_address)
       VALUES ($1, $2, 'school.deletion_failed', 'school', $3, $4::jsonb, $5)`,
      [actor.actorId, school.id, school.id, JSON.stringify({
        name: school.name,
        schoolCode: school.school_code,
        errorCode,
      }), actor.ipAddress],
    );
  }

  async finalizeSchoolDeletion(school, actor) {
    return transaction(this.platformPool, async (client) => {
      const result = await client.query(
        `DELETE FROM schools WHERE id = $1
         RETURNING id, name, school_code`,
        [school.id],
      );
      if (!result.rows[0]) {
        return false;
      }
      await writeAudit(client, {
        ...actor,
        action: 'school.deleted',
        resourceType: 'school',
        resourceId: school.id,
        details: {
          name: school.name,
          schoolCode: school.school_code,
          schemaName: school.schema_name,
        },
      });
      return true;
    });
  }
}

export const superAdminRepository = new SuperAdminRepository();
