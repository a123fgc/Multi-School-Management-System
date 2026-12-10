const DEFAULT_SCHOOL_SETTINGS = {
  contactEmail: null,
  contactPhone: null,
  address: null,
  website: null,
  timezone: 'Asia/Karachi',
  currency: 'PKR',
  dateFormat: 'DD/MM/YYYY',
};

const PERMISSION_DEFAULTS = {
  manageTeachers: false,
  manageStudents: false,
  manageAcademics: false,
  manageEnrollments: false,
  manageFees: false,
  manageAnnouncements: false,
};

const audienceByRole = {
  principal: 'principals',
  teacher: 'teachers',
  student: 'students',
};

const roleByAudience = {
  principals: 'principal',
  teachers: 'teacher',
  students: 'student',
};

function databaseError(code, message) {
  return Object.assign(new Error(message), { code });
}

async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'The operation failed and its transaction could not be rolled back.');
    }
    throw error;
  } finally {
    client.release();
  }
}

async function writeAudit(client, actor, action, resourceType, resourceId, details = {}) {
  const user = actor?.user ?? {};
  const schoolActor = user.scope === 'school';
  await client.query(
    `INSERT INTO audit_logs
       (actor_id, actor_ref, actor_role, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::inet)`,
    [
      schoolActor ? user.id : null,
      user.id ? String(user.id) : null,
      user.role ?? 'system',
      action,
      resourceType,
      resourceId === null || resourceId === undefined ? null : String(resourceId),
      JSON.stringify(details),
      actor?.ipAddress ?? null,
    ],
  );
}

function announcement(row) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    audience: row.audience,
    publishedAt: row.published_at,
    expiresAt: row.expires_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class Phase10Repository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async getPrincipalPermissions() {
    const result = await this.pool.query(
      `SELECT value FROM school_settings WHERE key = 'principal_permissions'`,
    );
    return { ...PERMISSION_DEFAULTS, ...(result.rows[0]?.value ?? {}) };
  }

  async listAnnouncements({ role, canManage, page, pageSize, q }) {
    const values = [];
    const where = [];
    if (role !== 'admin' && !canManage) {
      values.push(audienceByRole[role] ?? role);
      where.push(`a.published_at IS NOT NULL
        AND (a.expires_at IS NULL OR a.expires_at > now())
        AND a.audience IN ('all', $${values.length})`);
    }
    if (q) {
      values.push(`%${q}%`);
      const position = values.length;
      where.push(`(a.title ILIKE $${position} OR a.body ILIKE $${position})`);
    }
    const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const count = await this.pool.query(
      `SELECT count(*)::int AS total FROM announcements a ${filter}`,
      values,
    );
    const offset = (page - 1) * pageSize;
    const pageValues = [...values, pageSize, offset];
    const result = await this.pool.query(
      `SELECT a.id, a.title, a.body, a.audience, a.published_at, a.expires_at,
              a.created_by, a.created_at, a.updated_at
       FROM announcements a
       ${filter}
       ORDER BY a.created_at DESC, a.id
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return { items: result.rows.map(announcement), total: count.rows[0].total };
  }

  async createAnnouncement(input, actor) {
    return transaction(this.pool, async (client) => {
      const creator = actor.user?.scope === 'school' ? actor.user.id : null;
      const result = await client.query(
        `INSERT INTO announcements (title, body, audience, expires_at, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, body, audience, published_at, expires_at, created_by, created_at, updated_at`,
        [input.title, input.body, input.audience, input.expiresAt ?? null, creator],
      );
      const item = announcement(result.rows[0]);
      await writeAudit(client, actor, 'announcement.created', 'announcement', item.id, {
        audience: item.audience,
      });
      return item;
    });
  }

  async updateAnnouncement(id, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id, published_at FROM announcements WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!current.rowCount) return null;
      if (current.rows[0].published_at) {
        throw databaseError('ANNOUNCEMENT_MUST_BE_UNPUBLISHED', 'Unpublish the announcement before editing it.');
      }

      const columns = {
        title: 'title',
        body: 'body',
        audience: 'audience',
        expiresAt: 'expires_at',
      };
      const values = [];
      const updates = [];
      for (const [field, column] of Object.entries(columns)) {
        if (Object.hasOwn(input, field)) {
          values.push(input[field]);
          updates.push(`${column} = $${values.length}`);
        }
      }
      values.push(id);
      const result = await client.query(
        `UPDATE announcements
         SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $${values.length}
         RETURNING id, title, body, audience, published_at, expires_at, created_by, created_at, updated_at`,
        values,
      );
      await writeAudit(client, actor, 'announcement.updated', 'announcement', id, {
        changedFields: Object.keys(input),
      });
      return announcement(result.rows[0]);
    });
  }

  async deleteAnnouncement(id, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id, published_at FROM announcements WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!current.rowCount) return null;
      if (current.rows[0].published_at) {
        throw databaseError('ANNOUNCEMENT_MUST_BE_UNPUBLISHED', 'Unpublish the announcement before deleting it.');
      }
      await client.query('DELETE FROM announcements WHERE id = $1', [id]);
      await writeAudit(client, actor, 'announcement.deleted', 'announcement', id);
      return { id };
    });
  }

  async publishAnnouncement(id, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        `SELECT id, title, body, audience, published_at, expires_at
         FROM announcements WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!current.rowCount) return null;
      const item = current.rows[0];
      if (item.published_at) {
        throw databaseError('ANNOUNCEMENT_ALREADY_PUBLISHED', 'This announcement is already published.');
      }
      if (item.expires_at && new Date(item.expires_at).getTime() <= Date.now()) {
        throw databaseError('ANNOUNCEMENT_EXPIRED', 'An announcement cannot be published after its expiry time.');
      }
      const published = await client.query(
        `UPDATE announcements SET published_at = now(), updated_at = now()
         WHERE id = $1
         RETURNING id, title, body, audience, published_at, expires_at, created_by, created_at, updated_at`,
        [id],
      );
      const recipients = await client.query(
        `INSERT INTO notifications (user_id, title, body, type, announcement_id)
         SELECT u.id, $1, $2, 'announcement', $3
         FROM users u
         WHERE u.is_active = true
           AND ($4::text IS NULL OR u.role = $4)
         ON CONFLICT (announcement_id, user_id)
           WHERE announcement_id IS NOT NULL
         DO NOTHING`,
        [item.title, item.body, id, roleByAudience[item.audience] ?? null],
      );
      await writeAudit(client, actor, 'announcement.published', 'announcement', id, {
        audience: item.audience,
        recipients: recipients.rowCount,
      });
      return { ...announcement(published.rows[0]), notificationCount: recipients.rowCount };
    });
  }

  async unpublishAnnouncement(id, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id, published_at FROM announcements WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!current.rowCount) return null;
      if (!current.rows[0].published_at) {
        throw databaseError('ANNOUNCEMENT_NOT_PUBLISHED', 'This announcement is not published.');
      }
      await client.query(
        'UPDATE announcements SET published_at = NULL, updated_at = now() WHERE id = $1',
        [id],
      );
      const removed = await client.query(
        'DELETE FROM notifications WHERE announcement_id = $1',
        [id],
      );
      await writeAudit(client, actor, 'announcement.unpublished', 'announcement', id, {
        removedNotifications: removed.rowCount,
      });
      return { id };
    });
  }

  async listNotifications(userId, { page, pageSize, unreadOnly }) {
    const conditions = ['user_id = $1'];
    const values = [userId];
    if (unreadOnly) conditions.push('read_at IS NULL');
    const where = conditions.join(' AND ');
    const count = await this.pool.query(
      `SELECT count(*)::int AS total FROM notifications WHERE ${where}`,
      values,
    );
    const unread = await this.pool.query(
      'SELECT count(*)::int AS total FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [userId],
    );
    const pageValues = [...values, pageSize, (page - 1) * pageSize];
    const result = await this.pool.query(
      `SELECT id, title, body, type, announcement_id, read_at, created_at
       FROM notifications WHERE ${where}
       ORDER BY created_at DESC, id
       LIMIT $2 OFFSET $3`,
      pageValues,
    );
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        type: row.type,
        announcementId: row.announcement_id,
        readAt: row.read_at,
        createdAt: row.created_at,
      })),
      total: count.rows[0].total,
      unreadCount: unread.rows[0].total,
      page,
      pageSize,
    };
  }

  async markNotificationRead(notificationId, userId, read) {
    const result = await this.pool.query(
      `UPDATE notifications
       SET read_at = CASE WHEN $3::boolean THEN COALESCE(read_at, now()) ELSE NULL END
       WHERE id = $1 AND user_id = $2
       RETURNING id, read_at`,
      [notificationId, userId, read],
    );
    return result.rows[0] ?? null;
  }

  async markAllNotificationsRead(userId) {
    const result = await this.pool.query(
      `UPDATE notifications SET read_at = now()
       WHERE user_id = $1 AND read_at IS NULL`,
      [userId],
    );
    return { updatedCount: result.rowCount };
  }

  async getSchoolSettings() {
    const result = await this.pool.query(
      `SELECT value FROM school_settings WHERE key = 'general'`,
    );
    return { ...DEFAULT_SCHOOL_SETTINGS, ...(result.rows[0]?.value ?? {}) };
  }

  async updateSchoolSettings(input, actor) {
    return transaction(this.pool, async (client) => {
      const creator = actor.user?.scope === 'school' ? actor.user.id : null;
      await client.query(
        `INSERT INTO school_settings (key, value, updated_by)
         VALUES ('general', $1::jsonb, $2)
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [JSON.stringify(input), creator],
      );
      await writeAudit(client, actor, 'school.settings_updated', 'school_settings', 'general', {
        changedFields: Object.keys(input),
      });
      return input;
    });
  }

  async reportOptions() {
    const [sessions, classes, settings] = await Promise.all([
      this.pool.query(
        `SELECT id, name, is_current FROM academic_sessions ORDER BY start_date DESC`,
      ),
      this.pool.query(
        `SELECT c.id, c.name, c.academic_session_id, s.name AS session_name
         FROM classes c
         JOIN academic_sessions s ON s.id = c.academic_session_id
         ORDER BY s.start_date DESC, c.name`,
      ),
      this.pool.query(`SELECT value FROM school_settings WHERE key = 'general'`),
    ]);
    return {
      sessions: sessions.rows.map((row) => ({
        id: row.id,
        name: row.name,
        isCurrent: row.is_current,
      })),
      classes: classes.rows.map((row) => ({
        id: row.id,
        name: row.name,
        academicSessionId: row.academic_session_id,
        sessionName: row.session_name,
      })),
      currency: settings.rows[0]?.value?.currency ?? 'PKR',
    };
  }

  async overview({ includeFinancials }) {
    const result = await this.pool.query(
      `WITH school_today AS (
         SELECT (now() AT TIME ZONE COALESCE(
           (SELECT value->>'timezone' FROM school_settings WHERE key = 'general'),
           'Asia/Karachi'
         ))::date AS today
       ), current_session AS (
         SELECT id FROM academic_sessions WHERE is_current = true LIMIT 1
       ), attendance_today AS (
         SELECT count(*)::int AS total,
                count(*) FILTER (WHERE a.status = 'present')::int AS present,
                count(*) FILTER (WHERE a.status = 'late')::int AS late,
                count(*) FILTER (WHERE a.status = 'absent')::int AS absent
         FROM attendance a
         JOIN enrollments e ON e.id = a.enrollment_id AND e.student_id = a.student_id
         JOIN current_session cs ON cs.id = e.academic_session_id
         WHERE a.attendance_date = (SELECT today FROM school_today)
       )
       SELECT
         (SELECT count(*)::int FROM users WHERE role = 'student' AND is_active = true) AS active_students,
         (SELECT count(*)::int FROM users WHERE role = 'teacher' AND is_active = true) AS active_teachers,
         (SELECT count(*)::int FROM classes c JOIN current_session cs ON cs.id = c.academic_session_id) AS current_classes,
         at.total AS attendance_marked_today,
         at.present AS present_today,
         at.late AS late_today,
         at.absent AS absent_today,
         CASE WHEN at.present + at.late + at.absent = 0 THEN null
           ELSE round((at.present + at.late)::numeric * 100 / (at.present + at.late + at.absent), 1)
         END AS attendance_rate_today,
         (SELECT count(*)::int FROM exams ex JOIN current_session cs ON cs.id = ex.academic_session_id
           WHERE ex.exam_date >= (SELECT today FROM school_today)
             AND ex.exam_date < (SELECT today FROM school_today) + 30) AS upcoming_exams,
         COALESCE(
           (SELECT value->>'currency' FROM school_settings WHERE key = 'general'),
           'PKR'
         ) AS currency
       FROM attendance_today at`,
    );
    const row = result.rows[0];
    const overview = {
      activeStudents: row.active_students,
      activeTeachers: row.active_teachers,
      currentClasses: row.current_classes,
      attendanceMarkedToday: row.attendance_marked_today,
      presentToday: row.present_today,
      lateToday: row.late_today,
      absentToday: row.absent_today,
      attendanceRateToday: row.attendance_rate_today === null ? null : Number(row.attendance_rate_today),
      upcomingExams: row.upcoming_exams,
      currency: row.currency,
      pendingFees: null,
    };
    if (includeFinancials) {
      const fees = await this.pool.query(
        `SELECT count(*)::int AS invoice_count,
                COALESCE(sum(amount_due - amount_paid), 0)::numeric(14, 2) AS outstanding
         FROM student_fees sf
         JOIN fee_structures fs ON fs.id = sf.fee_structure_id
         WHERE amount_due > amount_paid
           AND COALESCE(sf.academic_session_id, fs.academic_session_id) = COALESCE(
             (SELECT id FROM academic_sessions WHERE is_current = true LIMIT 1),
             COALESCE(sf.academic_session_id, fs.academic_session_id)
           )`,
      );
      overview.pendingFees = {
        invoices: fees.rows[0].invoice_count,
        outstanding: fees.rows[0].outstanding,
      };
    }
    return overview;
  }

  async attendanceReport(filters) {
    const result = await this.pool.query(
      `WITH school_today AS (
         SELECT (now() AT TIME ZONE COALESCE(
           (SELECT value->>'timezone' FROM school_settings WHERE key = 'general'),
           'Asia/Karachi'
         ))::date AS today
       )
       SELECT a.attendance_date, c.id AS class_id, c.name AS class_name,
              count(*)::int AS total,
              count(*) FILTER (WHERE a.status = 'present')::int AS present,
              count(*) FILTER (WHERE a.status = 'late')::int AS late,
              count(*) FILTER (WHERE a.status = 'absent')::int AS absent,
              count(*) FILTER (WHERE a.status = 'excused')::int AS excused
       FROM attendance a
       JOIN enrollments e ON e.id = a.enrollment_id AND e.student_id = a.student_id
       JOIN classes c ON c.id = e.class_id
       CROSS JOIN school_today
       WHERE a.attendance_date BETWEEN COALESCE($1::date, school_today.today - 29)
         AND COALESCE($2::date, school_today.today)
         AND ($3::uuid IS NULL OR e.academic_session_id = $3)
         AND ($4::uuid IS NULL OR c.id = $4)
       GROUP BY a.attendance_date, c.id, c.name
       ORDER BY a.attendance_date DESC, c.name
       LIMIT 5000`,
      [filters.fromDate ?? null, filters.toDate ?? null, filters.sessionId ?? null, filters.classId ?? null],
    );
    return result.rows.map((row) => ({
      attendanceDate: row.attendance_date,
      classId: row.class_id,
      className: row.class_name,
      total: row.total,
      present: row.present,
      late: row.late,
      absent: row.absent,
      excused: row.excused,
    }));
  }

  async classReport({ sessionId, classId }) {
    const result = await this.pool.query(
      `SELECT c.id AS class_id, c.name AS class_name, s.id AS session_id, s.name AS session_name,
              count(DISTINCT e.student_id) FILTER (WHERE e.status = 'active')::int AS active_students,
              count(DISTINCT ts.teacher_id) FILTER (WHERE u.is_active = true)::int AS active_teachers,
              count(DISTINCT sec.id)::int AS sections
       FROM classes c
       JOIN academic_sessions s ON s.id = c.academic_session_id
       LEFT JOIN enrollments e ON e.class_id = c.id AND e.academic_session_id = c.academic_session_id
       LEFT JOIN sections sec ON sec.class_id = c.id
       LEFT JOIN teacher_subjects ts ON ts.class_id = c.id
       LEFT JOIN users u ON u.id = ts.teacher_id
       WHERE ($1::uuid IS NULL OR c.academic_session_id = $1)
         AND ($2::uuid IS NULL OR c.id = $2)
       GROUP BY c.id, c.name, s.id, s.name, s.start_date
       ORDER BY s.start_date DESC, c.name
       LIMIT 1000`,
      [sessionId ?? null, classId ?? null],
    );
    return result.rows.map((row) => ({
      classId: row.class_id,
      className: row.class_name,
      sessionId: row.session_id,
      sessionName: row.session_name,
      activeStudents: row.active_students,
      activeTeachers: row.active_teachers,
      sections: row.sections,
    }));
  }

  async academicReport({ sessionId, classId }) {
    const result = await this.pool.query(
      `SELECT c.id AS class_id, c.name AS class_name, sub.name AS subject_name,
              count(DISTINCT ex.id)::int AS exams,
              count(DISTINCT m.id) FILTER (WHERE e.id IS NOT NULL)::int AS marks_entered,
              count(DISTINCT e.student_id) FILTER (WHERE e.id IS NOT NULL)::int AS students_assessed,
              round(avg(m.marks_obtained / ex.maximum_marks * 100)
                FILTER (WHERE e.id IS NOT NULL), 2) AS average_percentage
       FROM exams ex
       JOIN classes c ON c.id = ex.class_id
       JOIN subjects sub ON sub.id = ex.subject_id
       LEFT JOIN marks m ON m.exam_id = ex.id
       LEFT JOIN enrollments e
         ON e.student_id = m.student_id
        AND e.academic_session_id = ex.academic_session_id
        AND e.class_id = ex.class_id
        AND e.status = 'active'
       WHERE ($1::uuid IS NULL OR ex.academic_session_id = $1)
         AND ($2::uuid IS NULL OR ex.class_id = $2)
       GROUP BY c.id, c.name, sub.id, sub.name
       ORDER BY c.name, sub.name
       LIMIT 1000`,
      [sessionId ?? null, classId ?? null],
    );
    return result.rows.map((row) => ({
      classId: row.class_id,
      className: row.class_name,
      subjectName: row.subject_name,
      exams: row.exams,
      marksEntered: row.marks_entered,
      studentsAssessed: row.students_assessed,
      averagePercentage: row.average_percentage === null ? null : Number(row.average_percentage),
    }));
  }

  async pendingFeesReport({ sessionId, classId }) {
    const result = await this.pool.query(
      `SELECT COALESCE(sf.class_id, fs.class_id) AS class_id,
              COALESCE(c.name, 'School-wide') AS class_name,
              count(*)::int AS outstanding_invoices,
              count(DISTINCT sf.student_id)::int AS students,
              COALESCE(sum(sf.amount_due - sf.amount_paid), 0)::numeric(14, 2) AS outstanding
       FROM student_fees sf
       JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       LEFT JOIN classes c ON c.id = COALESCE(sf.class_id, fs.class_id)
       WHERE sf.amount_due > sf.amount_paid
         AND COALESCE(sf.academic_session_id, fs.academic_session_id) = COALESCE(
           $1::uuid,
           (SELECT id FROM academic_sessions WHERE is_current = true LIMIT 1),
           COALESCE(sf.academic_session_id, fs.academic_session_id)
         )
         AND ($2::uuid IS NULL OR COALESCE(sf.class_id, fs.class_id) = $2)
       GROUP BY COALESCE(sf.class_id, fs.class_id), COALESCE(c.name, 'School-wide')
       ORDER BY outstanding DESC, class_name
       LIMIT 1000`,
      [sessionId ?? null, classId ?? null],
    );
    return result.rows.map((row) => ({
      classId: row.class_id,
      className: row.class_name,
      outstandingInvoices: row.outstanding_invoices,
      students: row.students,
      outstanding: row.outstanding,
    }));
  }

  async listAuditLogs({ page, pageSize, q, action }) {
    const values = [];
    const conditions = [];
    if (action) {
      values.push(action);
      conditions.push(`l.action = $${values.length}`);
    }
    if (q) {
      values.push(`%${q}%`);
      const index = values.length;
      conditions.push(`(l.action ILIKE $${index}
        OR l.resource_type ILIKE $${index}
        OR COALESCE(l.resource_id, '') ILIKE $${index}
        OR COALESCE(l.actor_ref, '') ILIKE $${index}
        OR l.details::text ILIKE $${index})`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const count = await this.pool.query(
      `SELECT count(*)::int AS total FROM audit_logs l ${where}`,
      values,
    );
    const pageValues = [...values, pageSize, (page - 1) * pageSize];
    const result = await this.pool.query(
      `SELECT l.id, l.actor_id, l.actor_ref, l.actor_role, u.full_name AS actor_name,
              l.action, l.resource_type, l.resource_id, l.details, l.ip_address, l.created_at
       FROM audit_logs l
       LEFT JOIN users u ON u.id = l.actor_id
       ${where}
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        actorRef: row.actor_ref,
        actorRole: row.actor_role,
        actorName: row.actor_name,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        details: row.details,
        ipAddress: row.ip_address,
        createdAt: row.created_at,
      })),
      total: count.rows[0].total,
      page,
      pageSize,
    };
  }
}
