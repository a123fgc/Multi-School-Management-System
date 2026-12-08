function domainError(code, message) {
  return Object.assign(new Error(message), { code });
}

function auditActorId(actor) {
  return actor.user.scope === 'school' ? actor.user.id : null;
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
        throw new AggregateError([error, rollbackError], 'Classroom transaction rollback failed.');
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

async function audit(client, actor, action, resource, id, details = {}) {
  await client.query(
    `INSERT INTO audit_logs (actor_id, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      actor.user.scope === 'school' ? actor.user.id : null,
      action,
      resource,
      id ?? null,
      JSON.stringify(details),
      actor.ipAddress ?? null,
    ],
  );
}

function mapAttendance(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    admissionNumber: row.admission_number,
    enrollmentId: row.enrollment_id,
    classId: row.class_id,
    className: row.class_name,
    sectionId: row.section_id,
    sectionName: row.section_name,
    attendanceDate: row.attendance_date,
    status: row.status,
    remarks: row.remarks,
    markedBy: row.marked_by,
  };
}

function mapHomework(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    teacherId: row.teacher_id,
    teacherName: row.teacher_name,
    classId: row.class_id,
    className: row.class_name,
    sectionId: row.section_id,
    sectionName: row.section_name,
    dueDate: row.due_date,
    attachmentUrl: row.attachment_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapExam(row) {
  return {
    id: row.id,
    academicSessionId: row.academic_session_id,
    sessionName: row.session_name,
    classId: row.class_id,
    className: row.class_name,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    name: row.name,
    examDate: row.exam_date,
    maximumMarks: Number(row.maximum_marks),
    createdBy: row.created_by,
    marksEntered: row.marks_entered ?? 0,
    studentCount: row.student_count ?? 0,
  };
}

export class ClassroomRepository {
  constructor({ pool }) {
    if (!pool || typeof pool.connect !== 'function') {
      throw new Error('A tenant PostgreSQL pool is required.');
    }
    this.pool = pool;
  }

  async listAssignments(actor) {
    const result = await this.pool.query(
      `SELECT ts.id, ts.teacher_id, ts.subject_id, ts.class_id, ts.section_id,
              u.full_name AS teacher_name, tp.employee_id, s.name AS subject_name,
              c.name AS class_name, c.academic_session_id, a.name AS session_name,
              sec.name AS section_name
       FROM teacher_subjects ts
       INNER JOIN users u ON u.id = ts.teacher_id AND u.role = 'teacher' AND u.is_active = true
       INNER JOIN teacher_profiles tp ON tp.user_id = u.id
       INNER JOIN subjects s ON s.id = ts.subject_id
       INNER JOIN classes c ON c.id = ts.class_id
       INNER JOIN academic_sessions a ON a.id = c.academic_session_id
       INNER JOIN sections sec ON sec.id = ts.section_id
       WHERE ($1::uuid IS NULL OR ts.teacher_id = $1)
       ORDER BY c.name, sec.name, s.name, u.full_name`,
      [actor.user.role === 'teacher' ? actor.user.id : null],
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
      academicSessionId: row.academic_session_id,
      sessionName: row.session_name,
    }));
  }

  async listStudents(filters) {
    const values = [
      filters.q ?? null,
      filters.classId ?? null,
      filters.sectionId ?? null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `u.role = 'student' AND u.is_active = true
      AND ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%'
        OR u.email ILIKE '%' || $1 || '%' OR sp.admission_number ILIKE '%' || $1 || '%')
      AND ($2::uuid IS NULL OR en.class_id = $2)
      AND ($3::uuid IS NULL OR en.section_id = $3)
      AND (en.id IS NULL OR en.status = 'active')`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT u.id, u.full_name, u.email, sp.admission_number, en.class_id,
                c.name AS class_name, en.section_id, sec.name AS section_name,
                en.academic_session_id, a.name AS session_name
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN enrollments en ON en.student_id = u.id
           AND en.academic_session_id = (SELECT id FROM academic_sessions WHERE is_current = true)
         LEFT JOIN classes c ON c.id = en.class_id
         LEFT JOIN sections sec ON sec.id = en.section_id
         LEFT JOIN academic_sessions a ON a.id = en.academic_session_id
         WHERE ${where}
         ORDER BY u.full_name LIMIT $4 OFFSET $5`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN enrollments en ON en.student_id = u.id
           AND en.academic_session_id = (SELECT id FROM academic_sessions WHERE is_current = true)
         WHERE ${where}`,
        values.slice(0, 3),
      ),
    ]);
    return {
      items: items.rows.map((row) => ({
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        admissionNumber: row.admission_number,
        classId: row.class_id,
        className: row.class_name,
        sectionId: row.section_id,
        sectionName: row.section_name,
        academicSessionId: row.academic_session_id,
        sessionName: row.session_name,
      })),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async assertTeacherAssignment(client, actor, classId, sectionId, subjectId = null) {
    if (actor.user.role !== 'teacher') return;
    const result = await client.query(
      `SELECT 1 FROM teacher_subjects
       WHERE teacher_id = $1 AND class_id = $2 AND section_id = $3
         AND ($4::uuid IS NULL OR subject_id = $4)
       LIMIT 1`,
      [actor.user.id, classId, sectionId, subjectId],
    );
    if (!result.rows[0]) {
      throw domainError('TEACHER_NOT_ASSIGNED', 'You are not assigned to this class, section, or subject.');
    }
  }

  async listAttendance(filters, actor) {
    const teacherId = actor.user.role === 'teacher' ? actor.user.id : null;
    const studentId = actor.user.role === 'student' ? actor.user.id : filters.studentId ?? null;
    const values = [
      filters.date ?? null,
      filters.fromDate ?? null,
      filters.toDate ?? null,
      filters.classId ?? null,
      filters.sectionId ?? null,
      studentId,
      filters.status ?? null,
      teacherId,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::date IS NULL OR at.attendance_date = $1)
      AND ($2::date IS NULL OR at.attendance_date >= $2)
      AND ($3::date IS NULL OR at.attendance_date <= $3)
      AND ($4::uuid IS NULL OR e.class_id = $4)
      AND ($5::uuid IS NULL OR e.section_id = $5)
      AND ($6::uuid IS NULL OR at.student_id = $6)
      AND ($7::text IS NULL OR at.status = $7)
      AND ($8::uuid IS NULL OR EXISTS (
        SELECT 1 FROM teacher_subjects ts
        WHERE ts.teacher_id = $8 AND ts.class_id = e.class_id AND ts.section_id = e.section_id
      ))`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT at.id, at.student_id, u.full_name AS student_name, sp.admission_number,
                at.enrollment_id, e.attendance_date, at.status, at.remarks, at.marked_by,
                e.class_id, c.name AS class_name, e.section_id, sec.name AS section_name
         FROM attendance at
         INNER JOIN enrollments e ON e.id = at.enrollment_id
         INNER JOIN users u ON u.id = at.student_id
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         INNER JOIN classes c ON c.id = e.class_id
         INNER JOIN sections sec ON sec.id = e.section_id
         WHERE ${where}
         ORDER BY at.attendance_date DESC, u.full_name
         LIMIT $9 OFFSET $10`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM attendance at
         INNER JOIN enrollments e ON e.id = at.enrollment_id
         WHERE ${where}`,
        values.slice(0, 8),
      ),
    ]);
    return {
      items: items.rows.map(mapAttendance),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async getAttendanceSheet({ date, classId, sectionId }, actor, client = this.pool) {
    await this.assertTeacherAssignment(client, actor, classId, sectionId);
    const result = await client.query(
      `SELECT e.id AS enrollment_id, e.student_id, u.full_name AS student_name,
              sp.admission_number, e.class_id, c.name AS class_name,
              e.section_id, sec.name AS section_name,
              at.id, at.status, at.remarks, at.marked_by, $3::date AS attendance_date
       FROM enrollments e
       INNER JOIN users u ON u.id = e.student_id AND u.is_active = true
       INNER JOIN student_profiles sp ON sp.user_id = u.id
       INNER JOIN classes c ON c.id = e.class_id
       INNER JOIN sections sec ON sec.id = e.section_id
       LEFT JOIN attendance at
         ON at.enrollment_id = e.id AND at.attendance_date = $3::date
       WHERE e.class_id = $1 AND e.section_id = $2 AND e.status = 'active'
         AND c.academic_session_id = (
           SELECT id FROM academic_sessions WHERE is_current = true
         )
       ORDER BY u.full_name`,
      [classId, sectionId, date],
    );
    return result.rows.map((row) => ({
      ...mapAttendance(row),
      status: row.status ?? 'absent',
    }));
  }

  async saveAttendanceSheet(input, actor) {
    return transaction(this.pool, async (client) => {
      await this.assertTeacherAssignment(client, actor, input.classId, input.sectionId);
      const enrollments = await client.query(
        `SELECT e.id, e.student_id
         FROM enrollments e
         INNER JOIN classes c ON c.id = e.class_id
         WHERE e.class_id = $1 AND e.section_id = $2 AND e.status = 'active'
           AND c.academic_session_id = (SELECT id FROM academic_sessions WHERE is_current = true)
         FOR UPDATE OF e`,
        [input.classId, input.sectionId],
      );
      const validIds = new Set(enrollments.rows.map((row) => row.student_id));
      for (const record of input.records) {
        if (!validIds.has(record.studentId)) {
          throw domainError('STUDENT_NOT_IN_SECTION', 'Attendance includes a student not actively enrolled in this current section.');
        }
      }
      for (const record of input.records) {
        const enrollmentId = enrollments.rows.find((row) => row.student_id === record.studentId).id;
        await client.query(
          `INSERT INTO attendance
             (enrollment_id, student_id, attendance_date, status, marked_by, remarks)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (enrollment_id, attendance_date)
           DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by,
                         remarks = EXCLUDED.remarks, updated_at = now()`,
          [enrollmentId, record.studentId, input.date, record.status, auditActorId(actor), record.remarks ?? null],
        );
      }
      await audit(client, actor, 'attendance.sheet_saved', 'attendance', null, {
        date: input.date,
        classId: input.classId,
        sectionId: input.sectionId,
        recordCount: input.records.length,
      });
      return this.getAttendanceSheet({ ...input }, actor, client);
    });
  }

  async listTeacherAttendance(filters, actor) {
    const teacherId = actor.user.role === 'teacher' ? actor.user.id : filters.teacherId ?? null;
    const values = [
      filters.date ?? null,
      filters.fromDate ?? null,
      filters.toDate ?? null,
      teacherId,
      filters.status ?? null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::date IS NULL OR ta.attendance_date = $1)
      AND ($2::date IS NULL OR ta.attendance_date >= $2)
      AND ($3::date IS NULL OR ta.attendance_date <= $3)
      AND ($4::uuid IS NULL OR ta.teacher_id = $4)
      AND ($5::text IS NULL OR ta.status = $5)`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT ta.id, ta.teacher_id, u.full_name AS teacher_name, tp.employee_id,
                ta.attendance_date, ta.status, ta.remarks, ta.marked_by
         FROM teacher_attendance ta
         INNER JOIN users u ON u.id = ta.teacher_id
         INNER JOIN teacher_profiles tp ON tp.user_id = u.id
         WHERE ${where}
         ORDER BY ta.attendance_date DESC, u.full_name
         LIMIT $6 OFFSET $7`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM teacher_attendance ta
         WHERE ${where}`,
        values.slice(0, 5),
      ),
    ]);
    return {
      items: items.rows.map((row) => ({
        id: row.id,
        teacherId: row.teacher_id,
        teacherName: row.teacher_name,
        employeeId: row.employee_id,
        attendanceDate: row.attendance_date,
        status: row.status,
        remarks: row.remarks,
        markedBy: row.marked_by,
      })),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async getTeacherAttendanceSheet(date, client = this.pool) {
    const result = await client.query(
      `SELECT u.id AS teacher_id, u.full_name AS teacher_name, tp.employee_id,
              ta.id, ta.attendance_date, ta.status, ta.remarks
       FROM users u
       INNER JOIN teacher_profiles tp ON tp.user_id = u.id
       LEFT JOIN teacher_attendance ta
         ON ta.teacher_id = u.id AND ta.attendance_date = $1::date
       WHERE u.role = 'teacher' AND u.is_active = true
       ORDER BY u.full_name`,
      [date],
    );
    return result.rows.map((row) => ({
      id: row.id,
      teacherId: row.teacher_id,
      teacherName: row.teacher_name,
      employeeId: row.employee_id,
      attendanceDate: row.attendance_date,
      status: row.status ?? 'absent',
      remarks: row.remarks,
    }));
  }

  async saveTeacherAttendanceSheet(input, actor) {
    return transaction(this.pool, async (client) => {
      const teacherIds = await client.query(
        `SELECT id FROM users WHERE role = 'teacher' AND is_active = true
         AND id = ANY($1::uuid[]) FOR UPDATE`,
        [input.records.map((record) => record.teacherId)],
      );
      const validIds = new Set(teacherIds.rows.map((row) => row.id));
      for (const record of input.records) {
        if (!validIds.has(record.teacherId)) {
          throw domainError('TEACHER_NOT_FOUND', 'Attendance includes a missing or inactive teacher.');
        }
      }
      for (const record of input.records) {
        await client.query(
          `INSERT INTO teacher_attendance (teacher_id, attendance_date, status, marked_by, remarks)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (teacher_id, attendance_date)
           DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by,
                         remarks = EXCLUDED.remarks, updated_at = now()`,
          [record.teacherId, input.date, record.status, auditActorId(actor), record.remarks ?? null],
        );
      }
      await audit(client, actor, 'teacher_attendance.sheet_saved', 'teacher_attendance', null, {
        date: input.date,
        recordCount: input.records.length,
      });
      return this.getTeacherAttendanceSheet(input.date, client);
    });
  }

  async listHomework(filters, actor) {
    const teacherId = actor.user.role === 'teacher' ? actor.user.id : null;
    const studentId = actor.user.role === 'student' ? actor.user.id : null;
    const values = [
      teacherId,
      studentId,
      filters.classId ?? null,
      filters.sectionId ?? null,
      filters.subjectId ?? null,
      filters.dueAfter ?? null,
      filters.dueBefore ?? null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::uuid IS NULL OR h.teacher_id = $1)
      AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM enrollments e
        WHERE e.student_id = $2 AND e.class_id = h.class_id AND e.section_id = h.section_id
          AND e.status = 'active'
      ))
      AND ($3::uuid IS NULL OR h.class_id = $3)
      AND ($4::uuid IS NULL OR h.section_id = $4)
      AND ($5::uuid IS NULL OR h.subject_id = $5)
      AND ($6::date IS NULL OR h.due_date >= $6)
      AND ($7::date IS NULL OR h.due_date <= $7)`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT h.*, s.name AS subject_name, u.full_name AS teacher_name,
                c.name AS class_name, sec.name AS section_name
         FROM homework h
         INNER JOIN subjects s ON s.id = h.subject_id
         INNER JOIN users u ON u.id = h.teacher_id
         INNER JOIN classes c ON c.id = h.class_id
         INNER JOIN sections sec ON sec.id = h.section_id
         WHERE ${where}
         ORDER BY h.due_date, h.created_at DESC
         LIMIT $8 OFFSET $9`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total FROM homework h WHERE ${where}`,
        values.slice(0, 7),
      ),
    ]);
    return { items: items.rows.map(mapHomework), total: count.rows[0].total, page: filters.page, pageSize: filters.pageSize };
  }

  async validateHomeworkAssignment(client, actor, input) {
    const result = await client.query(
      `SELECT 1 FROM teacher_subjects
       WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3 AND section_id = $4`,
      [actor.user.role === 'teacher' ? actor.user.id : input.teacherId, input.subjectId, input.classId, input.sectionId],
    );
    if (!result.rows[0]) {
      throw domainError('INVALID_HOMEWORK_ASSIGNMENT', 'The teacher must be assigned to this subject, class, and section.');
    }
  }

  async createHomework(input, actor) {
    return transaction(this.pool, async (client) => {
      const teacherId = actor.user.role === 'teacher' ? actor.user.id : input.teacherId;
      if (!teacherId) throw domainError('TEACHER_REQUIRED', 'Select a teacher for this homework.');
      await this.validateHomeworkAssignment(client, actor, { ...input, teacherId });
      const result = await client.query(
        `INSERT INTO homework
           (title, description, subject_id, teacher_id, class_id, section_id, due_date, attachment_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          input.title, input.description ?? null, input.subjectId, teacherId,
          input.classId, input.sectionId, input.dueDate, input.attachmentUrl ?? null,
        ],
      );
      await audit(client, actor, 'homework.created', 'homework', result.rows[0].id, {
        classId: input.classId, sectionId: input.sectionId, subjectId: input.subjectId,
      });
      return this.getHomework(result.rows[0].id, client);
    });
  }

  async getHomework(homeworkId, client = this.pool) {
    const result = await client.query(
      `SELECT h.*, s.name AS subject_name, u.full_name AS teacher_name,
              c.name AS class_name, sec.name AS section_name
       FROM homework h
       INNER JOIN subjects s ON s.id = h.subject_id
       INNER JOIN users u ON u.id = h.teacher_id
       INNER JOIN classes c ON c.id = h.class_id
       INNER JOIN sections sec ON sec.id = h.section_id
       WHERE h.id = $1`,
      [homeworkId],
    );
    return result.rows[0] ? mapHomework(result.rows[0]) : null;
  }

  async updateHomework(homeworkId, input, actor) {
    return transaction(this.pool, async (client) => {
      const existing = await client.query('SELECT * FROM homework WHERE id = $1 FOR UPDATE', [homeworkId]);
      if (!existing.rows[0]) return null;
      const homework = existing.rows[0];
      if (actor.user.role === 'teacher' && homework.teacher_id !== actor.user.id) {
        throw domainError('HOMEWORK_NOT_OWNED', 'Teachers can only edit homework they created.');
      }
      const next = {
        title: input.title ?? homework.title,
        description: Object.hasOwn(input, 'description') ? input.description : homework.description,
        subjectId: input.subjectId ?? homework.subject_id,
        classId: input.classId ?? homework.class_id,
        sectionId: input.sectionId ?? homework.section_id,
        dueDate: input.dueDate ?? homework.due_date,
        attachmentUrl: Object.hasOwn(input, 'attachmentUrl') ? input.attachmentUrl : homework.attachment_url,
        teacherId: homework.teacher_id,
      };
      await this.validateHomeworkAssignment(client, actor, next);
      await client.query(
        `UPDATE homework
         SET title = $2, description = $3, subject_id = $4, class_id = $5, section_id = $6,
             due_date = $7, attachment_url = $8, updated_at = now()
         WHERE id = $1`,
        [
          homeworkId, next.title, next.description, next.subjectId, next.classId,
          next.sectionId, next.dueDate, next.attachmentUrl,
        ],
      );
      await audit(client, actor, 'homework.updated', 'homework', homeworkId, { changedFields: Object.keys(input) });
      return this.getHomework(homeworkId, client);
    });
  }

  async deleteHomework(homeworkId, actor) {
    return transaction(this.pool, async (client) => {
      const existing = await client.query('SELECT teacher_id FROM homework WHERE id = $1 FOR UPDATE', [homeworkId]);
      if (!existing.rows[0]) return null;
      if (actor.user.role === 'teacher' && existing.rows[0].teacher_id !== actor.user.id) {
        throw domainError('HOMEWORK_NOT_OWNED', 'Teachers can only delete homework they created.');
      }
      await client.query('DELETE FROM homework WHERE id = $1', [homeworkId]);
      await audit(client, actor, 'homework.deleted', 'homework', homeworkId);
      return { id: homeworkId };
    });
  }

  async listExams(filters, actor) {
    const teacherId = actor.user.role === 'teacher' ? actor.user.id : null;
    const studentId = actor.user.role === 'student' ? actor.user.id : null;
    const values = [
      teacherId,
      studentId,
      filters.sessionId ?? null,
      filters.classId ?? null,
      filters.subjectId ?? null,
      filters.fromDate ?? null,
      filters.toDate ?? null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::uuid IS NULL OR EXISTS (
        SELECT 1 FROM teacher_subjects ts
        WHERE ts.teacher_id = $1 AND ts.class_id = ex.class_id AND ts.subject_id = ex.subject_id
      ))
      AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM enrollments en
        WHERE en.student_id = $2 AND en.class_id = ex.class_id
          AND en.academic_session_id = ex.academic_session_id AND en.status = 'active'
      ))
      AND ($3::uuid IS NULL OR ex.academic_session_id = $3)
      AND ($4::uuid IS NULL OR ex.class_id = $4)
      AND ($5::uuid IS NULL OR ex.subject_id = $5)
      AND ($6::date IS NULL OR ex.exam_date >= $6)
      AND ($7::date IS NULL OR ex.exam_date <= $7)`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT ex.id, ex.academic_session_id, a.name AS session_name, ex.class_id,
                c.name AS class_name, ex.subject_id, s.name AS subject_name, ex.name,
                ex.exam_date, ex.maximum_marks, ex.created_by,
                count(m.id)::int AS marks_entered,
                (SELECT count(*)::int FROM enrollments en
                 WHERE en.class_id = ex.class_id AND en.academic_session_id = ex.academic_session_id
                   AND en.status = 'active') AS student_count
         FROM exams ex
         INNER JOIN academic_sessions a ON a.id = ex.academic_session_id
         INNER JOIN classes c ON c.id = ex.class_id
         INNER JOIN subjects s ON s.id = ex.subject_id
         LEFT JOIN marks m ON m.exam_id = ex.id
         WHERE ${where}
         GROUP BY ex.id, a.name, c.name, s.name
         ORDER BY ex.exam_date DESC, ex.name
         LIMIT $8 OFFSET $9`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total FROM exams ex WHERE ${where}`,
        values.slice(0, 7),
      ),
    ]);
    return { items: items.rows.map(mapExam), total: count.rows[0].total, page: filters.page, pageSize: filters.pageSize };
  }

  async assertExamAssignment(client, actor, exam) {
    if (actor.user.role !== 'teacher') return;
    const result = await client.query(
      `SELECT 1 FROM teacher_subjects ts
       INNER JOIN classes c ON c.id = ts.class_id
       WHERE ts.teacher_id = $1 AND ts.subject_id = $2 AND ts.class_id = $3
         AND c.academic_session_id = $4`,
      [actor.user.id, exam.subjectId, exam.classId, exam.academicSessionId],
    );
    if (!result.rows[0]) {
      throw domainError('TEACHER_NOT_ASSIGNED', 'You are not assigned to this exam subject and class.');
    }
  }

  async createExam(input, actor) {
    return transaction(this.pool, async (client) => {
      await this.assertExamAssignment(client, actor, input);
      const classRecord = await client.query(
        `SELECT 1 FROM classes WHERE id = $1 AND academic_session_id = $2`,
        [input.classId, input.academicSessionId],
      );
      if (!classRecord.rows[0]) throw domainError('INVALID_EXAM_CLASS', 'The class does not belong to this academic session.');
      const result = await client.query(
        `INSERT INTO exams
           (academic_session_id, class_id, subject_id, name, exam_date, maximum_marks, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          input.academicSessionId, input.classId, input.subjectId,
          input.name, input.examDate, input.maximumMarks, auditActorId(actor),
        ],
      );
      await audit(client, actor, 'exam.created', 'exam', result.rows[0].id, input);
      return this.getExam(result.rows[0].id, client);
    });
  }

  async getExam(examId, client = this.pool) {
    const result = await client.query(
      `SELECT ex.id, ex.academic_session_id, a.name AS session_name, ex.class_id,
              c.name AS class_name, ex.subject_id, s.name AS subject_name, ex.name,
              ex.exam_date, ex.maximum_marks, ex.created_by
       FROM exams ex
       INNER JOIN academic_sessions a ON a.id = ex.academic_session_id
       INNER JOIN classes c ON c.id = ex.class_id
       INNER JOIN subjects s ON s.id = ex.subject_id
       WHERE ex.id = $1`,
      [examId],
    );
    return result.rows[0] ? mapExam(result.rows[0]) : null;
  }

  async updateExam(examId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT * FROM exams WHERE id = $1 FOR UPDATE', [examId]);
      if (!current.rows[0]) return null;
      const exam = current.rows[0];
      if (actor.user.role === 'teacher' && exam.created_by !== actor.user.id) {
        throw domainError('EXAM_NOT_OWNED', 'Teachers can only edit exams they created.');
      }
      const next = {
        academicSessionId: input.academicSessionId ?? exam.academic_session_id,
        classId: input.classId ?? exam.class_id,
        subjectId: input.subjectId ?? exam.subject_id,
        name: input.name ?? exam.name,
        examDate: input.examDate ?? exam.exam_date,
        maximumMarks: input.maximumMarks ?? Number(exam.maximum_marks),
      };
      await this.assertExamAssignment(client, actor, next);
      const invalidClass = await client.query(
        'SELECT 1 FROM classes WHERE id = $1 AND academic_session_id = $2',
        [next.classId, next.academicSessionId],
      );
      if (!invalidClass.rows[0]) throw domainError('INVALID_EXAM_CLASS', 'The class does not belong to this academic session.');
      const marks = await client.query(
        'SELECT max(marks_obtained) AS maximum FROM marks WHERE exam_id = $1',
        [examId],
      );
      if (marks.rows[0].maximum !== null && Number(marks.rows[0].maximum) > next.maximumMarks) {
        throw domainError('EXAM_MAXIMUM_BELOW_MARKS', 'Maximum marks cannot be lower than marks already awarded.');
      }
      await client.query(
        `UPDATE exams
         SET academic_session_id = $2, class_id = $3, subject_id = $4, name = $5,
             exam_date = $6, maximum_marks = $7, updated_at = now()
         WHERE id = $1`,
        [examId, next.academicSessionId, next.classId, next.subjectId, next.name, next.examDate, next.maximumMarks],
      );
      await audit(client, actor, 'exam.updated', 'exam', examId, { changedFields: Object.keys(input) });
      return this.getExam(examId, client);
    });
  }

  async deleteExam(examId, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT created_by FROM exams WHERE id = $1 FOR UPDATE', [examId]);
      if (!current.rows[0]) return null;
      if (actor.user.role === 'teacher' && current.rows[0].created_by !== actor.user.id) {
        throw domainError('EXAM_NOT_OWNED', 'Teachers can only delete exams they created.');
      }
      const marks = await client.query('SELECT count(*)::int AS total FROM marks WHERE exam_id = $1', [examId]);
      if (marks.rows[0].total > 0) {
        throw domainError('EXAM_HAS_MARKS', 'Remove existing marks before deleting this exam.');
      }
      await client.query('DELETE FROM exams WHERE id = $1', [examId]);
      await audit(client, actor, 'exam.deleted', 'exam', examId);
      return { id: examId };
    });
  }

  async getMarksSheet(examId, actor, client = this.pool) {
    const examResult = await client.query('SELECT * FROM exams WHERE id = $1', [examId]);
    if (!examResult.rows[0]) return null;
    const exam = examResult.rows[0];
    await this.assertExamAssignment(client, actor, {
      classId: exam.class_id,
      subjectId: exam.subject_id,
      academicSessionId: exam.academic_session_id,
    });
    const result = await client.query(
      `SELECT u.id AS student_id, u.full_name AS student_name, sp.admission_number,
              en.section_id, sec.name AS section_name,
              m.id, m.marks_obtained, m.remarks
       FROM enrollments en
       INNER JOIN users u ON u.id = en.student_id AND u.is_active = true
       INNER JOIN student_profiles sp ON sp.user_id = u.id
       INNER JOIN sections sec ON sec.id = en.section_id
       LEFT JOIN marks m ON m.exam_id = $1 AND m.student_id = u.id
       WHERE en.class_id = $2 AND en.academic_session_id = $3 AND en.status = 'active'
         AND ($4::uuid IS NULL OR EXISTS (
           SELECT 1 FROM teacher_subjects ts
           WHERE ts.teacher_id = $4 AND ts.class_id = en.class_id
             AND ts.section_id = en.section_id AND ts.subject_id = $5
         ))
       ORDER BY sec.name, u.full_name`,
      [examId, exam.class_id, exam.academic_session_id, actor.user.role === 'teacher' ? actor.user.id : null, exam.subject_id],
    );
    return {
      exam: await this.getExam(examId, client),
      items: result.rows.map((row) => ({
        studentId: row.student_id,
        studentName: row.student_name,
        admissionNumber: row.admission_number,
        sectionId: row.section_id,
        sectionName: row.section_name,
        marksId: row.id,
        marksObtained: row.marks_obtained === null ? null : Number(row.marks_obtained),
        remarks: row.remarks,
      })),
    };
  }

  async saveMarksSheet(examId, records, actor) {
    return transaction(this.pool, async (client) => {
      const examResult = await client.query('SELECT * FROM exams WHERE id = $1 FOR UPDATE', [examId]);
      if (!examResult.rows[0]) return null;
      const exam = examResult.rows[0];
      await this.assertExamAssignment(client, actor, {
        classId: exam.class_id,
        subjectId: exam.subject_id,
        academicSessionId: exam.academic_session_id,
      });
      const maximum = Number(exam.maximum_marks);
      const activeEnrollmentIds = await client.query(
        `SELECT en.student_id, en.section_id
         FROM enrollments en
         WHERE en.class_id = $1 AND en.academic_session_id = $2 AND en.status = 'active'
         FOR UPDATE`,
        [exam.class_id, exam.academic_session_id],
      );
      const eligible = new Map(activeEnrollmentIds.rows.map((row) => [row.student_id, row.section_id]));
      for (const record of records) {
        if (Number(record.marksObtained) > maximum) {
          throw domainError('MARKS_EXCEED_MAXIMUM', `Marks cannot exceed the exam maximum of ${maximum}.`);
        }
        const sectionId = eligible.get(record.studentId);
        if (!sectionId) {
          throw domainError('STUDENT_NOT_IN_EXAM', 'Marks include a student not actively enrolled in this exam class.');
        }
        if (actor.user.role === 'teacher') {
          const assigned = await client.query(
            `SELECT 1 FROM teacher_subjects
             WHERE teacher_id = $1 AND class_id = $2 AND section_id = $3 AND subject_id = $4`,
            [actor.user.id, exam.class_id, sectionId, exam.subject_id],
          );
          if (!assigned.rows[0]) {
            throw domainError('TEACHER_NOT_ASSIGNED', 'You are not assigned to mark this student in this subject and section.');
          }
        }
      }
      for (const record of records) {
        await client.query(
          `INSERT INTO marks (exam_id, student_id, marks_obtained, remarks, entered_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (exam_id, student_id)
           DO UPDATE SET marks_obtained = EXCLUDED.marks_obtained, remarks = EXCLUDED.remarks,
                         entered_by = EXCLUDED.entered_by, updated_at = now()`,
          [examId, record.studentId, record.marksObtained, record.remarks ?? null, auditActorId(actor)],
        );
      }
      await audit(client, actor, 'marks.sheet_saved', 'exam', examId, { recordCount: records.length });
      return this.getMarksSheet(examId, actor, client);
    });
  }

  async listResults(filters, actor) {
    const studentId = actor.user.role === 'student' ? actor.user.id : filters.studentId;
    if (!studentId) throw domainError('STUDENT_REQUIRED', 'Select a student to view results.');
    const values = [
      studentId,
      filters.sessionId ?? null,
      filters.classId ?? null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const result = await this.pool.query(
      `SELECT ex.id AS exam_id, ex.name AS exam_name, ex.exam_date,
              ex.maximum_marks, s.name AS subject_name, a.name AS session_name,
              c.name AS class_name, m.marks_obtained, m.remarks,
              CASE WHEN m.id IS NULL THEN 'pending' ELSE 'published' END AS result_status
       FROM enrollments en
       INNER JOIN exams ex
         ON ex.class_id = en.class_id AND ex.academic_session_id = en.academic_session_id
       INNER JOIN subjects s ON s.id = ex.subject_id
       INNER JOIN academic_sessions a ON a.id = ex.academic_session_id
       INNER JOIN classes c ON c.id = ex.class_id
       LEFT JOIN marks m ON m.exam_id = ex.id AND m.student_id = en.student_id
       WHERE en.student_id = $1 AND en.status = 'active'
         AND ($2::uuid IS NULL OR en.academic_session_id = $2)
         AND ($3::uuid IS NULL OR en.class_id = $3)
       ORDER BY ex.exam_date DESC, s.name
       LIMIT $4 OFFSET $5`,
      values,
    );
    const total = await this.pool.query(
      `SELECT count(*)::int AS total
       FROM enrollments en
       INNER JOIN exams ex
         ON ex.class_id = en.class_id AND ex.academic_session_id = en.academic_session_id
       WHERE en.student_id = $1 AND en.status = 'active'
         AND ($2::uuid IS NULL OR en.academic_session_id = $2)
         AND ($3::uuid IS NULL OR en.class_id = $3)`,
      values.slice(0, 3),
    );
    return {
      items: result.rows.map((row) => ({
        examId: row.exam_id,
        examName: row.exam_name,
        examDate: row.exam_date,
        subjectName: row.subject_name,
        sessionName: row.session_name,
        className: row.class_name,
        maximumMarks: Number(row.maximum_marks),
        marksObtained: row.marks_obtained === null ? null : Number(row.marks_obtained),
        percentage: row.marks_obtained === null
          ? null
          : Number(((Number(row.marks_obtained) / Number(row.maximum_marks)) * 100).toFixed(2)),
        remarks: row.remarks,
        status: row.result_status,
      })),
      total: total.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async getDashboard(actor) {
    if (actor.user.role === 'student') {
      const [attendance, homework, exams] = await Promise.all([
        this.pool.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE status = 'present')::int AS present,
                  count(*) FILTER (WHERE status = 'absent')::int AS absent
           FROM attendance WHERE student_id = $1`,
          [actor.user.id],
        ),
        this.pool.query(
          `SELECT count(*)::int AS total
           FROM homework h
           INNER JOIN enrollments en
             ON en.class_id = h.class_id AND en.section_id = h.section_id
           WHERE en.student_id = $1 AND en.status = 'active' AND h.due_date >= CURRENT_DATE`,
          [actor.user.id],
        ),
        this.pool.query(
          `SELECT count(*)::int AS total
           FROM exams ex
           INNER JOIN enrollments en
             ON en.class_id = ex.class_id AND en.academic_session_id = ex.academic_session_id
           WHERE en.student_id = $1 AND en.status = 'active'
             AND ex.exam_date >= CURRENT_DATE`,
          [actor.user.id],
        ),
      ]);
      return {
        role: 'student',
        attendance: attendance.rows[0],
        upcomingHomework: homework.rows[0].total,
        upcomingExams: exams.rows[0].total,
      };
    }

    if (actor.user.role === 'teacher') {
      const [assignments, homework, exams, attendance] = await Promise.all([
        this.pool.query(
          `SELECT count(*)::int AS total FROM teacher_subjects WHERE teacher_id = $1`,
          [actor.user.id],
        ),
        this.pool.query(
          `SELECT count(*)::int AS total FROM homework
           WHERE teacher_id = $1 AND due_date >= CURRENT_DATE AND due_date < CURRENT_DATE + 7`,
          [actor.user.id],
        ),
        this.pool.query(
          `SELECT count(*)::int AS total FROM exams ex
           WHERE ex.exam_date >= CURRENT_DATE AND ex.exam_date < CURRENT_DATE + 30
             AND EXISTS (SELECT 1 FROM teacher_subjects ts
                         WHERE ts.teacher_id = $1 AND ts.class_id = ex.class_id
                           AND ts.subject_id = ex.subject_id)`,
          [actor.user.id],
        ),
        this.pool.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE at.status = 'present')::int AS present
           FROM attendance at
           WHERE at.attendance_date = CURRENT_DATE
             AND EXISTS (SELECT 1 FROM enrollments en
                         JOIN teacher_subjects ts ON ts.class_id = en.class_id AND ts.section_id = en.section_id
                         WHERE en.id = at.enrollment_id AND ts.teacher_id = $1)`,
          [actor.user.id],
        ),
      ]);
      return {
        role: 'teacher',
        assignments: assignments.rows[0].total,
        homeworkDueThisWeek: homework.rows[0].total,
        upcomingExams: exams.rows[0].total,
        todayAttendance: attendance.rows[0],
      };
    }

    const [students, attendance, teacherAttendance, exams, homework] = await Promise.all([
      this.pool.query(`SELECT count(*)::int AS total FROM enrollments WHERE status = 'active'`),
      this.pool.query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE status = 'present')::int AS present,
                count(*) FILTER (WHERE status = 'absent')::int AS absent,
                count(*) FILTER (WHERE status = 'late')::int AS late,
                count(*) FILTER (WHERE status = 'excused')::int AS excused
         FROM attendance WHERE attendance_date = CURRENT_DATE`,
      ),
      this.pool.query(
        `SELECT count(*)::int AS marked,
                count(*) FILTER (WHERE status = 'present')::int AS present,
                count(*) FILTER (WHERE status = 'absent')::int AS absent
         FROM teacher_attendance WHERE attendance_date = CURRENT_DATE`,
      ),
      this.pool.query(
        `SELECT ex.id, ex.name, ex.exam_date, c.name AS class_name, s.name AS subject_name
         FROM exams ex
         INNER JOIN classes c ON c.id = ex.class_id
         INNER JOIN subjects s ON s.id = ex.subject_id
         WHERE ex.exam_date >= CURRENT_DATE
         ORDER BY ex.exam_date LIMIT 5`,
      ),
      this.pool.query(
        `SELECT h.id, h.title, h.due_date, c.name AS class_name, sec.name AS section_name
         FROM homework h
         INNER JOIN classes c ON c.id = h.class_id
         INNER JOIN sections sec ON sec.id = h.section_id
         WHERE h.due_date >= CURRENT_DATE
         ORDER BY h.due_date LIMIT 5`,
      ),
    ]);
    return {
      role: actor.user.role,
      activeEnrollments: students.rows[0].total,
      studentAttendanceToday: attendance.rows[0],
      teacherAttendanceToday: teacherAttendance.rows[0],
      upcomingExams: exams.rows,
      upcomingHomework: homework.rows,
    };
  }
}
