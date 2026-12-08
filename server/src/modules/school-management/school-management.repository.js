const DEFAULT_PRINCIPAL_PERMISSIONS = {
  manageTeachers: false,
  manageStudents: false,
  manageAcademics: false,
  manageEnrollments: false,
  manageFees: false,
  manageAnnouncements: false,
};

const userModels = {
  principal: {
    profileTable: 'principal_profiles',
    fields: { title: 'title', phone: 'phone' },
    select: 'p.title, p.phone',
    searchField: 'p.title',
  },
  teacher: {
    profileTable: 'teacher_profiles',
    fields: {
      phone: 'phone',
      qualification: 'qualification',
      dateOfJoining: 'date_of_joining',
    },
    select: 'p.employee_id, p.phone, p.qualification, p.date_of_joining',
    searchField: 'p.employee_id',
  },
  student: {
    profileTable: 'student_profiles',
    fields: {
      dateOfBirth: 'date_of_birth',
      guardianName: 'guardian_name',
      guardianPhone: 'guardian_phone',
      address: 'address',
    },
    select: 'p.admission_number, p.date_of_birth, p.guardian_name, p.guardian_phone, p.address',
    searchField: 'p.admission_number',
  },
};

function domainError(code, message) {
  return Object.assign(new Error(message), { code });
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
          'School management transaction failed and could not be rolled back.',
        );
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

function mapUser(row, role) {
  if (!row) {
    return null;
  }
  const user = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (role === 'principal') {
    user.title = row.title;
    user.phone = row.phone;
  } else if (role === 'teacher') {
    user.employeeId = row.employee_id;
    user.phone = row.phone;
    user.qualification = row.qualification;
    user.dateOfJoining = row.date_of_joining;
  } else {
    user.admissionNumber = row.admission_number;
    user.dateOfBirth = row.date_of_birth;
    user.guardianName = row.guardian_name;
    user.guardianPhone = row.guardian_phone;
    user.address = row.address;
  }
  return user;
}

async function writeAudit(client, actor, action, resourceType, resourceId, details = {}) {
  await client.query(
    `INSERT INTO audit_logs
       (actor_id, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      actor.userId ?? null,
      action,
      resourceType,
      resourceId ?? null,
      JSON.stringify(details),
      actor.ipAddress ?? null,
    ],
  );
}

async function selectUser(client, role, userId) {
  const model = userModels[role];
  const result = await client.query(
    `SELECT u.id, u.email, u.full_name, u.is_active, u.created_at, u.updated_at,
            ${model.select}
     FROM users AS u
     INNER JOIN ${model.profileTable} AS p ON p.user_id = u.id
     WHERE u.id = $1 AND u.role = $2`,
    [userId, role],
  );
  return mapUser(result.rows[0], role);
}

async function getSequenceValue(client, sequenceName, prefix) {
  const result = await client.query(
    `SELECT $1 || to_char(CURRENT_DATE, 'YYYY') || '-' ||
            lpad(nextval('${sequenceName}')::text, 6, '0') AS value`,
    [prefix],
  );
  return result.rows[0].value;
}

async function validateSectionForSession(client, classId, sectionId, sessionId, excludedEnrollmentId = null) {
  const section = await client.query(
    `SELECT s.id, s.capacity
     FROM sections AS s
     INNER JOIN classes AS c ON c.id = s.class_id
     WHERE c.id = $1 AND s.id = $2 AND c.academic_session_id = $3
     FOR UPDATE OF s`,
    [classId, sectionId, sessionId],
  );
  if (!section.rows[0]) {
    throw domainError('INVALID_CLASS_SECTION', 'The selected class and section do not belong to this academic session.');
  }

  if (section.rows[0].capacity !== null) {
    const enrolled = await client.query(
      `SELECT count(*)::int AS total
       FROM enrollments
      WHERE section_id = $1 AND status = 'active'
        AND ($2::uuid IS NULL OR id <> $2)`,
      [sectionId, excludedEnrollmentId],
    );
    if (enrolled.rows[0].total >= section.rows[0].capacity) {
      throw domainError('SECTION_CAPACITY_REACHED', 'The selected section has reached its capacity.');
    }
  }
}

export class SchoolManagementRepository {
  constructor({ pool }) {
    if (!pool || typeof pool.connect !== 'function') {
      throw new Error('A tenant PostgreSQL pool is required.');
    }
    this.pool = pool;
  }

  async listUsers(role, { page, pageSize, q, status }) {
    const model = userModels[role];
    const activeFilter = status === 'all' ? null : status === 'active';
    const values = [role, q || null, activeFilter, pageSize, (page - 1) * pageSize];
    const [itemsResult, countResult] = await Promise.all([
      this.pool.query(
        `SELECT u.id, u.email, u.full_name, u.is_active, u.created_at, u.updated_at,
                ${model.select}
         FROM users AS u
         INNER JOIN ${model.profileTable} AS p ON p.user_id = u.id
         WHERE u.role = $1
           AND ($2::text IS NULL OR u.email ILIKE '%' || $2 || '%'
                OR u.full_name ILIKE '%' || $2 || '%'
                OR ${model.searchField} ILIKE '%' || $2 || '%')
           AND ($3::boolean IS NULL OR u.is_active = $3)
         ORDER BY u.created_at DESC
         LIMIT $4 OFFSET $5`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM users AS u
         INNER JOIN ${model.profileTable} AS p ON p.user_id = u.id
         WHERE u.role = $1
           AND ($2::text IS NULL OR u.email ILIKE '%' || $2 || '%'
                OR u.full_name ILIKE '%' || $2 || '%'
                OR ${model.searchField} ILIKE '%' || $2 || '%')
           AND ($3::boolean IS NULL OR u.is_active = $3)`,
        [role, q || null, activeFilter],
      ),
    ]);
    return {
      items: itemsResult.rows.map((row) => mapUser(row, role)),
      total: countResult.rows[0].total,
      page,
      pageSize,
    };
  }

  async getUser(role, userId) {
    return selectUser(this.pool, role, userId);
  }

  async createPrincipal(input, actor) {
    return this.createProfiledUser('principal', input, actor);
  }

  async createTeacher(input, actor) {
    return this.createProfiledUser('teacher', input, actor);
  }

  async createProfiledUser(role, input, actor) {
    const model = userModels[role];
    return transaction(this.pool, async (client) => {
      const userResult = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [input.email, input.passwordHash, input.fullName, role],
      );
      const userId = userResult.rows[0].id;
      const fields = Object.entries(model.fields);
      const profileValues = fields.map(([field]) => input[field] ?? null);
      const profileColumns = fields.map(([, column]) => column);
      let generatedId;

      if (role === 'teacher') {
        generatedId = await getSequenceValue(client, 'teacher_employee_id_seq', 'EMP-');
        profileColumns.unshift('employee_id');
        profileValues.unshift(generatedId);
      }

      await client.query(
        `INSERT INTO ${model.profileTable} (user_id, ${profileColumns.join(', ')})
         VALUES ($1, ${profileValues.map((_, index) => `$${index + 2}`).join(', ')})`,
        [userId, ...profileValues],
      );
      await writeAudit(
        client,
        actor,
        `${role}.created`,
        role,
        userId,
        { generatedId: generatedId ?? null },
      );
      return selectUser(client, role, userId);
    });
  }

  async createStudent(input, actor) {
    return transaction(this.pool, async (client) => {
      const currentSession = await client.query(
        'SELECT id FROM academic_sessions WHERE is_current = true FOR SHARE',
      );
      if (!currentSession.rows[0]) {
        throw domainError('CURRENT_SESSION_REQUIRED', 'Create and select a current academic session before adding students.');
      }
      const sessionId = currentSession.rows[0].id;
      await validateSectionForSession(client, input.classId, input.sectionId, sessionId);

      const admissionNumber = await getSequenceValue(client, 'student_admission_number_seq', 'STU-');
      const userResult = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'student')
         RETURNING id`,
        [input.email, input.passwordHash, input.fullName],
      );
      const userId = userResult.rows[0].id;
      await client.query(
        `INSERT INTO student_profiles
           (user_id, admission_number, date_of_birth, guardian_name, guardian_phone, address)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          userId,
          admissionNumber,
          input.dateOfBirth ?? null,
          input.guardianName ?? null,
          input.guardianPhone ?? null,
          input.address ?? null,
        ],
      );
      const enrollment = await this.insertEnrollment(client, {
        studentId: userId,
        classId: input.classId,
        sectionId: input.sectionId,
        academicSessionId: sessionId,
      });
      await writeAudit(client, actor, 'student.created', 'student', userId, {
        admissionNumber,
        enrollmentId: enrollment.id,
      });
      return { ...(await selectUser(client, 'student', userId)), enrollment };
    });
  }

  async updateUser(role, userId, input, actor) {
    const model = userModels[role];
    return transaction(this.pool, async (client) => {
      const existing = await client.query(
        'SELECT id FROM users WHERE id = $1 AND role = $2 FOR UPDATE',
        [userId, role],
      );
      if (!existing.rows[0]) {
        return null;
      }
      await client.query(
        `UPDATE users
         SET email = COALESCE($2, email),
             full_name = COALESCE($3, full_name),
             updated_at = now()
         WHERE id = $1`,
        [userId, input.email ?? null, input.fullName ?? null],
      );

      const profileUpdates = Object.entries(model.fields)
        .filter(([field]) => Object.hasOwn(input, field));
      if (profileUpdates.length > 0) {
        const values = [userId];
        const assignments = profileUpdates.map(([field, column], index) => {
          values.push(input[field]);
          return `${column} = $${index + 2}`;
        });
        await client.query(
          `UPDATE ${model.profileTable}
           SET ${assignments.join(', ')}, updated_at = now()
           WHERE user_id = $1`,
          values,
        );
      }
      await writeAudit(client, actor, `${role}.updated`, role, userId, {
        changedFields: Object.keys(input),
      });
      return selectUser(client, role, userId);
    });
  }

  async setUserActive(role, userId, isActive, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        `UPDATE users
         SET is_active = $3, updated_at = now()
         WHERE id = $1 AND role = $2
         RETURNING id, email, full_name, is_active, created_at, updated_at`,
        [userId, role, isActive],
      );
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(
        client,
        actor,
        `${role}.${isActive ? 'activated' : 'deactivated'}`,
        role,
        userId,
        { isActive },
      );
      return selectUser(client, role, userId);
    });
  }

  async getPrincipalPermissions() {
    const result = await this.pool.query(
      `SELECT value FROM school_settings WHERE key = 'principal_permissions'`,
    );
    return { ...DEFAULT_PRINCIPAL_PERMISSIONS, ...(result.rows[0]?.value ?? {}) };
  }

  async updatePrincipalPermissions(changes, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        `SELECT value FROM school_settings
         WHERE key = 'principal_permissions' FOR UPDATE`,
      );
      const permissions = {
        ...DEFAULT_PRINCIPAL_PERMISSIONS,
        ...(current.rows[0]?.value ?? {}),
        ...changes,
      };
      await client.query(
        `INSERT INTO school_settings (key, value, updated_by)
         VALUES ('principal_permissions', $1::jsonb, $2)
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [JSON.stringify(permissions), actor.userId ?? null],
      );
      await writeAudit(client, actor, 'school.principal_permissions_updated', 'school_settings', 'principal_permissions', {
        changedFields: Object.keys(changes),
      });
      return permissions;
    });
  }

  async listAcademicSessions() {
    const result = await this.pool.query(
      `SELECT id, name, start_date, end_date, is_current, created_at, updated_at
       FROM academic_sessions
       ORDER BY start_date DESC, name`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      startDate: row.start_date,
      endDate: row.end_date,
      isCurrent: row.is_current,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async createAcademicSession(input, actor) {
    return transaction(this.pool, async (client) => {
      if (input.isCurrent) {
        await client.query('UPDATE academic_sessions SET is_current = false WHERE is_current = true');
      }
      const result = await client.query(
        `INSERT INTO academic_sessions (name, start_date, end_date, is_current)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, start_date, end_date, is_current, created_at, updated_at`,
        [input.name, input.startDate, input.endDate, input.isCurrent],
      );
      await writeAudit(client, actor, 'academic_session.created', 'academic_session', result.rows[0].id, {
        name: input.name,
      });
      return this.mapAcademicSession(result.rows[0]);
    });
  }

  async updateAcademicSession(sessionId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id FROM academic_sessions WHERE id = $1 FOR UPDATE',
        [sessionId],
      );
      if (!current.rows[0]) {
        return null;
      }
      if (input.isCurrent === true) {
        await client.query('UPDATE academic_sessions SET is_current = false WHERE is_current = true');
      }
      const result = await client.query(
        `UPDATE academic_sessions
         SET name = COALESCE($2, name),
             start_date = COALESCE($3, start_date),
             end_date = COALESCE($4, end_date),
             is_current = COALESCE($5, is_current),
             updated_at = now()
         WHERE id = $1
         RETURNING id, name, start_date, end_date, is_current, created_at, updated_at`,
        [sessionId, input.name ?? null, input.startDate ?? null, input.endDate ?? null, input.isCurrent ?? null],
      );
      await writeAudit(client, actor, 'academic_session.updated', 'academic_session', sessionId, {
        changedFields: Object.keys(input),
      });
      return this.mapAcademicSession(result.rows[0]);
    });
  }

  async setCurrentAcademicSession(sessionId, isCurrent, actor) {
    return transaction(this.pool, async (client) => {
      const existing = await client.query('SELECT id FROM academic_sessions WHERE id = $1', [sessionId]);
      if (!existing.rows[0]) {
        return null;
      }
      if (isCurrent) {
        await client.query('UPDATE academic_sessions SET is_current = false WHERE is_current = true');
      }
      const result = await client.query(
        `UPDATE academic_sessions
         SET is_current = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, name, start_date, end_date, is_current, created_at, updated_at`,
        [sessionId, isCurrent],
      );
      await writeAudit(client, actor, 'academic_session.current_changed', 'academic_session', sessionId, {
        isCurrent,
      });
      return this.mapAcademicSession(result.rows[0]);
    });
  }

  async deleteAcademicSession(sessionId, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id FROM academic_sessions WHERE id = $1 FOR UPDATE',
        [sessionId],
      );
      if (!current.rows[0]) return null;
      const dependencies = await client.query(
        'SELECT 1 FROM classes WHERE academic_session_id = $1 LIMIT 1',
        [sessionId],
      );
      if (dependencies.rowCount > 0) {
        throw domainError('ACADEMIC_SESSION_IN_USE', 'Remove its classes and related records before deleting this session.');
      }
      const result = await client.query(
        'DELETE FROM academic_sessions WHERE id = $1 RETURNING id, name',
        [sessionId],
      );
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(client, actor, 'academic_session.deleted', 'academic_session', sessionId, {
        name: result.rows[0].name,
      });
      return { id: sessionId };
    });
  }

  mapAcademicSession(row) {
    return {
      id: row.id,
      name: row.name,
      startDate: row.start_date,
      endDate: row.end_date,
      isCurrent: row.is_current,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listClasses({ sessionId }) {
    const result = await this.pool.query(
      `SELECT c.id, c.academic_session_id, c.name, c.description, c.created_at, c.updated_at,
              s.name AS session_name, count(DISTINCT sec.id)::int AS section_count,
              count(DISTINCT e.id)::int AS student_count
       FROM classes AS c
       INNER JOIN academic_sessions AS s ON s.id = c.academic_session_id
       LEFT JOIN sections AS sec ON sec.class_id = c.id
       LEFT JOIN enrollments AS e ON e.class_id = c.id AND e.status = 'active'
       WHERE ($1::uuid IS NULL OR c.academic_session_id = $1)
       GROUP BY c.id, s.name
       ORDER BY s.start_date DESC, c.name`,
      [sessionId ?? null],
    );
    return result.rows.map((row) => ({
      id: row.id,
      academicSessionId: row.academic_session_id,
      sessionName: row.session_name,
      name: row.name,
      description: row.description,
      sectionCount: row.section_count,
      studentCount: row.student_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async createClass(input, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        `INSERT INTO classes (academic_session_id, name, description)
         VALUES ($1, $2, $3)
         RETURNING id, academic_session_id, name, description, created_at, updated_at`,
        [input.academicSessionId, input.name, input.description ?? null],
      );
      await writeAudit(client, actor, 'class.created', 'class', result.rows[0].id, { name: input.name });
      return this.mapClass(result.rows[0]);
    });
  }

  async updateClass(classId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM classes WHERE id = $1 FOR UPDATE', [classId]);
      if (!current.rows[0]) {
        return null;
      }
      const values = [classId];
      const updates = [];
      for (const [field, column] of [['name', 'name'], ['description', 'description']]) {
        if (Object.hasOwn(input, field)) {
          values.push(input[field]);
          updates.push(`${column} = $${values.length}`);
        }
      }
      const result = await client.query(
        `UPDATE classes SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1
         RETURNING id, academic_session_id, name, description, created_at, updated_at`,
        values,
      );
      await writeAudit(client, actor, 'class.updated', 'class', classId, { changedFields: Object.keys(input) });
      return this.mapClass(result.rows[0]);
    });
  }

  async deleteClass(classId, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM classes WHERE id = $1 FOR UPDATE', [classId]);
      if (!current.rows[0]) return null;
      const dependent = await client.query(
        `SELECT 1 FROM sections WHERE class_id = $1
         UNION ALL SELECT 1 FROM exams WHERE class_id = $1
         UNION ALL SELECT 1 FROM timetable_entries WHERE class_id = $1
         LIMIT 1`,
        [classId],
      );
      if (dependent.rowCount > 0) {
        throw domainError('CLASS_IN_USE', 'Remove this class’s sections and related records before deleting it.');
      }
      const result = await client.query('DELETE FROM classes WHERE id = $1 RETURNING id, name', [classId]);
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(client, actor, 'class.deleted', 'class', classId, { name: result.rows[0].name });
      return { id: classId };
    });
  }

  mapClass(row) {
    return {
      id: row.id,
      academicSessionId: row.academic_session_id,
      name: row.name,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listSections({ classId }) {
    const result = await this.pool.query(
      `SELECT s.id, s.class_id, s.name, s.capacity, s.created_at, s.updated_at,
              c.name AS class_name, a.name AS session_name,
              count(e.id) FILTER (WHERE e.status = 'active')::int AS enrolled_count
       FROM sections AS s
       INNER JOIN classes AS c ON c.id = s.class_id
       INNER JOIN academic_sessions AS a ON a.id = c.academic_session_id
       LEFT JOIN enrollments AS e ON e.section_id = s.id
       WHERE ($1::uuid IS NULL OR s.class_id = $1)
       GROUP BY s.id, c.name, a.name
       ORDER BY a.start_date DESC, c.name, s.name`,
      [classId ?? null],
    );
    return result.rows.map((row) => ({
      id: row.id,
      classId: row.class_id,
      className: row.class_name,
      sessionName: row.session_name,
      name: row.name,
      capacity: row.capacity,
      enrolledCount: row.enrolled_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async createSection(input, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        `INSERT INTO sections (class_id, name, capacity)
         VALUES ($1, $2, $3)
         RETURNING id, class_id, name, capacity, created_at, updated_at`,
        [input.classId, input.name, input.capacity ?? null],
      );
      await writeAudit(client, actor, 'section.created', 'section', result.rows[0].id, {
        classId: input.classId,
        name: input.name,
      });
      return this.mapSection(result.rows[0]);
    });
  }

  async updateSection(sectionId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM sections WHERE id = $1 FOR UPDATE', [sectionId]);
      if (!current.rows[0]) {
        return null;
      }
      if (typeof input.capacity === 'number') {
        const enrolled = await client.query(
          `SELECT count(*)::int AS total FROM enrollments
           WHERE section_id = $1 AND status = 'active'`,
          [sectionId],
        );
        if (input.capacity < enrolled.rows[0].total) {
          throw domainError('SECTION_CAPACITY_BELOW_ENROLLMENT', 'Capacity cannot be lower than the active enrollment count.');
        }
      }
      const values = [sectionId];
      const updates = [];
      for (const [field, column] of [['name', 'name'], ['capacity', 'capacity']]) {
        if (Object.hasOwn(input, field)) {
          values.push(input[field]);
          updates.push(`${column} = $${values.length}`);
        }
      }
      const result = await client.query(
        `UPDATE sections SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1
         RETURNING id, class_id, name, capacity, created_at, updated_at`,
        values,
      );
      await writeAudit(client, actor, 'section.updated', 'section', sectionId, { changedFields: Object.keys(input) });
      return this.mapSection(result.rows[0]);
    });
  }

  async deleteSection(sectionId, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM sections WHERE id = $1 FOR UPDATE', [sectionId]);
      if (!current.rows[0]) return null;
      const dependent = await client.query(
        `SELECT 1 FROM enrollments WHERE section_id = $1
         UNION ALL SELECT 1 FROM teacher_subjects WHERE section_id = $1
         UNION ALL SELECT 1 FROM timetable_entries WHERE section_id = $1
         UNION ALL SELECT 1 FROM homework WHERE section_id = $1
         LIMIT 1`,
        [sectionId],
      );
      if (dependent.rowCount > 0) {
        throw domainError('SECTION_IN_USE', 'Remove this section’s enrollments and assignments before deleting it.');
      }
      const result = await client.query('DELETE FROM sections WHERE id = $1 RETURNING id, name', [sectionId]);
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(client, actor, 'section.deleted', 'section', sectionId, { name: result.rows[0].name });
      return { id: sectionId };
    });
  }

  mapSection(row) {
    return {
      id: row.id,
      classId: row.class_id,
      name: row.name,
      capacity: row.capacity,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listSubjects({ page, pageSize, q }) {
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT s.id, s.name, s.subject_code, s.description, s.created_at, s.updated_at,
                count(ts.id)::int AS assignment_count
         FROM subjects AS s
         LEFT JOIN teacher_subjects AS ts ON ts.subject_id = s.id
         WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%'
                OR s.subject_code ILIKE '%' || $1 || '%')
         GROUP BY s.id
         ORDER BY s.name
         LIMIT $2 OFFSET $3`,
        [q || null, pageSize, (page - 1) * pageSize],
      ),
      this.pool.query(
        `SELECT count(*)::int AS total FROM subjects
         WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%'
                OR subject_code ILIKE '%' || $1 || '%')`,
        [q || null],
      ),
    ]);
    return {
      items: items.rows.map((row) => ({
        id: row.id,
        name: row.name,
        subjectCode: row.subject_code,
        description: row.description,
        assignmentCount: row.assignment_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
      total: count.rows[0].total,
      page,
      pageSize,
    };
  }

  async createSubject(input, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        `INSERT INTO subjects (name, subject_code, description)
         VALUES ($1, $2, $3)
         RETURNING id, name, subject_code, description, created_at, updated_at`,
        [input.name, input.subjectCode, input.description ?? null],
      );
      await writeAudit(client, actor, 'subject.created', 'subject', result.rows[0].id, {
        subjectCode: input.subjectCode,
      });
      return this.mapSubject(result.rows[0]);
    });
  }

  async updateSubject(subjectId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM subjects WHERE id = $1 FOR UPDATE', [subjectId]);
      if (!current.rows[0]) {
        return null;
      }
      const values = [subjectId];
      const updates = [];
      for (const [field, column] of [['name', 'name'], ['subjectCode', 'subject_code'], ['description', 'description']]) {
        if (Object.hasOwn(input, field)) {
          values.push(input[field]);
          updates.push(`${column} = $${values.length}`);
        }
      }
      const result = await client.query(
        `UPDATE subjects SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1
         RETURNING id, name, subject_code, description, created_at, updated_at`,
        values,
      );
      await writeAudit(client, actor, 'subject.updated', 'subject', subjectId, { changedFields: Object.keys(input) });
      return this.mapSubject(result.rows[0]);
    });
  }

  async deleteSubject(subjectId, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query('DELETE FROM subjects WHERE id = $1 RETURNING id, name', [subjectId]);
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(client, actor, 'subject.deleted', 'subject', subjectId, { name: result.rows[0].name });
      return { id: subjectId };
    });
  }

  mapSubject(row) {
    return {
      id: row.id,
      name: row.name,
      subjectCode: row.subject_code,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listTeacherSubjects() {
    const result = await this.pool.query(
      `SELECT ts.id, ts.teacher_id, ts.subject_id, ts.class_id, ts.section_id,
              u.full_name AS teacher_name, tp.employee_id, s.name AS subject_name,
              c.name AS class_name, sec.name AS section_name
       FROM teacher_subjects AS ts
       INNER JOIN users AS u ON u.id = ts.teacher_id AND u.role = 'teacher'
       INNER JOIN teacher_profiles AS tp ON tp.user_id = u.id
       INNER JOIN subjects AS s ON s.id = ts.subject_id
       INNER JOIN classes AS c ON c.id = ts.class_id
       INNER JOIN sections AS sec ON sec.id = ts.section_id
       ORDER BY u.full_name, c.name, sec.name, s.name`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      teacherId: row.teacher_id,
      teacherName: row.teacher_name,
      employeeId: row.employee_id,
      subjectId: row.subject_id,
      subjectName: row.subject_name,
      classId: row.class_id,
      className: row.class_name,
      sectionId: row.section_id,
      sectionName: row.section_name,
    }));
  }

  async createTeacherSubject(input, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        `INSERT INTO teacher_subjects (teacher_id, subject_id, class_id, section_id)
         SELECT u.id, s.id, c.id, sec.id
         FROM users AS u
         CROSS JOIN subjects AS s
         CROSS JOIN classes AS c
         INNER JOIN sections AS sec ON sec.class_id = c.id
         WHERE u.id = $1 AND u.role = 'teacher' AND u.is_active = true
           AND s.id = $2 AND c.id = $3 AND sec.id = $4
         RETURNING id, teacher_id, subject_id, class_id, section_id`,
        [input.teacherId, input.subjectId, input.classId, input.sectionId],
      );
      if (!result.rows[0]) {
        throw domainError('INVALID_TEACHER_SUBJECT_ASSIGNMENT', 'Select an active teacher and a valid subject, class, and section.');
      }
      await writeAudit(client, actor, 'teacher_subject.created', 'teacher_subject', result.rows[0].id, input);
      return result.rows[0];
    });
  }

  async deleteTeacherSubject(assignmentId, actor) {
    return transaction(this.pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(7162201)');
      const timetableUse = await client.query(
        `SELECT 1
         FROM timetable_entries AS t
         INNER JOIN teacher_subjects AS ts
           ON ts.teacher_id = t.teacher_id
          AND ts.subject_id = t.subject_id
          AND ts.section_id = t.section_id
         WHERE ts.id = $1
         LIMIT 1`,
        [assignmentId],
      );
      if (timetableUse.rowCount > 0) {
        throw domainError(
          'TEACHER_SUBJECT_IN_USE',
          'Remove this timetable entry before deleting the teacher-subject assignment.',
        );
      }
      const result = await client.query(
        'DELETE FROM teacher_subjects WHERE id = $1 RETURNING id',
        [assignmentId],
      );
      if (!result.rows[0]) {
        return null;
      }
      await writeAudit(client, actor, 'teacher_subject.deleted', 'teacher_subject', assignmentId);
      return { id: assignmentId };
    });
  }

  async listTimetableEntries({ sessionId, classId, sectionId }) {
    const result = await this.pool.query(
      `SELECT t.id, t.academic_session_id, t.class_id, t.section_id, t.subject_id,
              t.teacher_id, t.day_of_week, t.starts_at, t.ends_at, t.room,
              a.name AS session_name, c.name AS class_name, sec.name AS section_name,
              s.name AS subject_name, u.full_name AS teacher_name, tp.employee_id
       FROM timetable_entries AS t
       INNER JOIN academic_sessions AS a ON a.id = t.academic_session_id
       INNER JOIN classes AS c ON c.id = t.class_id
       INNER JOIN sections AS sec ON sec.id = t.section_id
       INNER JOIN subjects AS s ON s.id = t.subject_id
       INNER JOIN users AS u ON u.id = t.teacher_id
       INNER JOIN teacher_profiles AS tp ON tp.user_id = u.id
       WHERE ($1::uuid IS NULL OR t.academic_session_id = $1)
         AND ($2::uuid IS NULL OR t.class_id = $2)
         AND ($3::uuid IS NULL OR t.section_id = $3)
       ORDER BY t.day_of_week, t.starts_at, c.name, sec.name`,
      [sessionId ?? null, classId ?? null, sectionId ?? null],
    );
    return result.rows.map((row) => this.mapTimetableEntry(row));
  }

  async validateTimetableAssignment(client, entry) {
    const result = await client.query(
      `SELECT 1
       FROM classes AS c
       INNER JOIN sections AS sec ON sec.class_id = c.id
       INNER JOIN teacher_subjects AS ts
         ON ts.class_id = c.id AND ts.section_id = sec.id
        AND ts.subject_id = $4 AND ts.teacher_id = $5
       INNER JOIN users AS u ON u.id = ts.teacher_id AND u.role = 'teacher' AND u.is_active = true
       WHERE c.id = $2 AND c.academic_session_id = $1 AND sec.id = $3`,
      [entry.academicSessionId, entry.classId, entry.sectionId, entry.subjectId, entry.teacherId],
    );
    if (!result.rows[0]) {
      throw domainError(
        'INVALID_TIMETABLE_ASSIGNMENT',
        'The teacher must be active and assigned to this subject, class, and section.',
      );
    }
  }

  async validateTimetableConflict(client, entry, excludedEntryId = null) {
    const result = await client.query(
      `SELECT (section_id = $1) AS section_conflict
       FROM timetable_entries
       WHERE day_of_week = $2
         AND starts_at < $4::time AND ends_at > $3::time
         AND (section_id = $1 OR teacher_id = $5)
         AND ($6::uuid IS NULL OR id <> $6)
       LIMIT 1`,
      [
        entry.sectionId,
        entry.dayOfWeek,
        entry.startsAt,
        entry.endsAt,
        entry.teacherId,
        excludedEntryId,
      ],
    );
    if (result.rows[0]) {
      const sectionConflict = result.rows[0].section_conflict;
      throw domainError(
        sectionConflict ? 'TIMETABLE_SECTION_CONFLICT' : 'TIMETABLE_TEACHER_CONFLICT',
        sectionConflict
          ? 'This section already has a class during the selected time.'
          : 'This teacher already has a class during the selected time.',
      );
    }
  }

  async createTimetableEntry(input, actor) {
    return transaction(this.pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(7162201)');
      await this.validateTimetableAssignment(client, input);
      await this.validateTimetableConflict(client, input);
      const result = await client.query(
        `INSERT INTO timetable_entries
           (academic_session_id, class_id, section_id, subject_id, teacher_id,
            day_of_week, starts_at, ends_at, room)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          input.academicSessionId,
          input.classId,
          input.sectionId,
          input.subjectId,
          input.teacherId,
          input.dayOfWeek,
          input.startsAt,
          input.endsAt,
          input.room ?? null,
        ],
      );
      await writeAudit(client, actor, 'timetable_entry.created', 'timetable_entry', result.rows[0].id, input);
      return this.getTimetableEntry(client, result.rows[0].id);
    });
  }

  async getTimetableEntry(client, timetableEntryId) {
    const result = await client.query(
      `SELECT t.id, t.academic_session_id, t.class_id, t.section_id, t.subject_id,
              t.teacher_id, t.day_of_week, t.starts_at, t.ends_at, t.room,
              a.name AS session_name, c.name AS class_name, sec.name AS section_name,
              s.name AS subject_name, u.full_name AS teacher_name, tp.employee_id
       FROM timetable_entries AS t
       INNER JOIN academic_sessions AS a ON a.id = t.academic_session_id
       INNER JOIN classes AS c ON c.id = t.class_id
       INNER JOIN sections AS sec ON sec.id = t.section_id
       INNER JOIN subjects AS s ON s.id = t.subject_id
       INNER JOIN users AS u ON u.id = t.teacher_id
       INNER JOIN teacher_profiles AS tp ON tp.user_id = u.id
       WHERE t.id = $1`,
      [timetableEntryId],
    );
    return result.rows[0] ? this.mapTimetableEntry(result.rows[0]) : null;
  }

  mapTimetableEntry(row) {
    return {
      id: row.id,
      academicSessionId: row.academic_session_id,
      sessionName: row.session_name,
      classId: row.class_id,
      className: row.class_name,
      sectionId: row.section_id,
      sectionName: row.section_name,
      subjectId: row.subject_id,
      subjectName: row.subject_name,
      teacherId: row.teacher_id,
      teacherName: row.teacher_name,
      employeeId: row.employee_id,
      dayOfWeek: row.day_of_week,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      room: row.room,
    };
  }

  async updateTimetableEntry(timetableEntryId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT * FROM timetable_entries WHERE id = $1 FOR UPDATE',
        [timetableEntryId],
      );
      if (!current.rows[0]) return null;
      await client.query('SELECT pg_advisory_xact_lock(7162201)');
      const existing = current.rows[0];
      const entry = {
        academicSessionId: input.academicSessionId ?? existing.academic_session_id,
        classId: input.classId ?? existing.class_id,
        sectionId: input.sectionId ?? existing.section_id,
        subjectId: input.subjectId ?? existing.subject_id,
        teacherId: input.teacherId ?? existing.teacher_id,
        dayOfWeek: input.dayOfWeek ?? existing.day_of_week,
        startsAt: input.startsAt ?? existing.starts_at,
        endsAt: input.endsAt ?? existing.ends_at,
        room: Object.hasOwn(input, 'room') ? input.room : existing.room,
      };
      await this.validateTimetableAssignment(client, entry);
      await this.validateTimetableConflict(client, entry, timetableEntryId);
      const result = await client.query(
        `UPDATE timetable_entries
         SET academic_session_id = $2, class_id = $3, section_id = $4,
             subject_id = $5, teacher_id = $6, day_of_week = $7,
             starts_at = $8, ends_at = $9, room = $10, updated_at = now()
         WHERE id = $1 RETURNING id`,
        [
          timetableEntryId,
          entry.academicSessionId,
          entry.classId,
          entry.sectionId,
          entry.subjectId,
          entry.teacherId,
          entry.dayOfWeek,
          entry.startsAt,
          entry.endsAt,
          entry.room,
        ],
      );
      await writeAudit(client, actor, 'timetable_entry.updated', 'timetable_entry', timetableEntryId, {
        changedFields: Object.keys(input),
      });
      return this.getTimetableEntry(client, result.rows[0].id);
    });
  }

  async deleteTimetableEntry(timetableEntryId, actor) {
    return transaction(this.pool, async (client) => {
      const result = await client.query(
        'DELETE FROM timetable_entries WHERE id = $1 RETURNING id',
        [timetableEntryId],
      );
      if (!result.rows[0]) return null;
      await writeAudit(client, actor, 'timetable_entry.deleted', 'timetable_entry', timetableEntryId);
      return { id: timetableEntryId };
    });
  }

  async listEnrollments({ sessionId, classId, sectionId, status, page, pageSize, q }) {
    const statusFilter = status === 'all' ? null : status;
    const values = [
      sessionId ?? null,
      classId ?? null,
      sectionId ?? null,
      statusFilter,
      q || null,
      pageSize,
      (page - 1) * pageSize,
    ];
    const where = `($1::uuid IS NULL OR e.academic_session_id = $1)
      AND ($2::uuid IS NULL OR e.class_id = $2)
      AND ($3::uuid IS NULL OR e.section_id = $3)
      AND ($4::text IS NULL OR e.status = $4)
      AND ($5::text IS NULL OR u.full_name ILIKE '%' || $5 || '%'
           OR u.email ILIKE '%' || $5 || '%' OR p.admission_number ILIKE '%' || $5 || '%')`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT e.id, e.student_id, e.academic_session_id, e.class_id, e.section_id,
                e.enrolled_at, e.status, u.full_name AS student_name, u.email,
                p.admission_number, a.name AS session_name, c.name AS class_name, sec.name AS section_name
         FROM enrollments AS e
         INNER JOIN users AS u ON u.id = e.student_id AND u.role = 'student'
         INNER JOIN student_profiles AS p ON p.user_id = u.id
         INNER JOIN academic_sessions AS a ON a.id = e.academic_session_id
         INNER JOIN classes AS c ON c.id = e.class_id
         INNER JOIN sections AS sec ON sec.id = e.section_id
         WHERE ${where}
         ORDER BY e.enrolled_at DESC, u.full_name
         LIMIT $6 OFFSET $7`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM enrollments AS e
         INNER JOIN users AS u ON u.id = e.student_id AND u.role = 'student'
         INNER JOIN student_profiles AS p ON p.user_id = u.id
         WHERE ${where}`,
        values.slice(0, 5),
      ),
    ]);
    return {
      items: items.rows.map((row) => ({
        id: row.id,
        studentId: row.student_id,
        studentName: row.student_name,
        email: row.email,
        admissionNumber: row.admission_number,
        academicSessionId: row.academic_session_id,
        sessionName: row.session_name,
        classId: row.class_id,
        className: row.class_name,
        sectionId: row.section_id,
        sectionName: row.section_name,
        enrolledAt: row.enrolled_at,
        status: row.status,
      })),
      total: count.rows[0].total,
      page,
      pageSize,
    };
  }

  async insertEnrollment(client, input) {
    const student = await client.query(
      `SELECT id FROM users
       WHERE id = $1 AND role = 'student' AND is_active = true
       FOR KEY SHARE`,
      [input.studentId],
    );
    if (!student.rows[0]) {
      throw domainError('STUDENT_NOT_ASSIGNABLE', 'Select an active student.');
    }
    await validateSectionForSession(client, input.classId, input.sectionId, input.academicSessionId);
    const result = await client.query(
      `INSERT INTO enrollments (student_id, academic_session_id, class_id, section_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, student_id, academic_session_id, class_id, section_id, enrolled_at, status`,
      [input.studentId, input.academicSessionId, input.classId, input.sectionId],
    );
    return result.rows[0];
  }

  async createEnrollment(input, actor) {
    return transaction(this.pool, async (client) => {
      let sessionId = input.academicSessionId;
      if (!sessionId) {
        const current = await client.query(
          'SELECT id FROM academic_sessions WHERE is_current = true FOR SHARE',
        );
        sessionId = current.rows[0]?.id;
      }
      if (!sessionId) {
        throw domainError('CURRENT_SESSION_REQUIRED', 'Create and select a current academic session before enrolling students.');
      }
      const enrollment = await this.insertEnrollment(client, { ...input, academicSessionId: sessionId });
      await writeAudit(client, actor, 'enrollment.created', 'enrollment', enrollment.id, input);
      return enrollment;
    });
  }

  async updateEnrollment(enrollmentId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        `SELECT id, student_id, academic_session_id, class_id, section_id, status
         FROM enrollments WHERE id = $1 FOR UPDATE`,
        [enrollmentId],
      );
      if (!current.rows[0]) {
        return null;
      }
      const enrollment = current.rows[0];
      if (input.classId || (input.status === 'active' && enrollment.status !== 'active')) {
        await validateSectionForSession(
          client,
          input.classId ?? enrollment.class_id,
          input.sectionId ?? enrollment.section_id,
          enrollment.academic_session_id,
          enrollment.id,
        );
      }
      const result = await client.query(
        `UPDATE enrollments
         SET class_id = COALESCE($2, class_id),
             section_id = COALESCE($3, section_id),
             status = COALESCE($4, status),
             updated_at = now()
         WHERE id = $1
         RETURNING id, student_id, academic_session_id, class_id, section_id, enrolled_at, status`,
        [enrollmentId, input.classId ?? null, input.sectionId ?? null, input.status ?? null],
      );
      await writeAudit(client, actor, 'enrollment.updated', 'enrollment', enrollmentId, {
        changedFields: Object.keys(input),
      });
      return result.rows[0];
    });
  }
}

