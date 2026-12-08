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
        throw new AggregateError([error, rollbackError], 'Fee transaction rollback failed.');
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

async function audit(client, actor, action, resource, resourceId, details = {}) {
  await client.query(
    `INSERT INTO audit_logs (actor_id, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      actor.user.scope === 'school' ? actor.user.id : null,
      action,
      resource,
      resourceId ?? null,
      JSON.stringify(details),
      actor.ipAddress ?? null,
    ],
  );
}

const feeStatus = `CASE
  WHEN sf.amount_paid >= sf.amount_due THEN 'paid'
  WHEN sf.amount_paid > 0 THEN 'partial'
  ELSE 'pending'
END`;

function mapFee(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    admissionNumber: row.admission_number,
    feeStructureId: row.fee_structure_id,
    feeName: row.fee_name,
    academicSessionId: row.academic_session_id,
    sessionName: row.session_name,
    classId: row.class_id,
    className: row.class_name,
    amountDue: row.amount_due,
    amountPaid: row.amount_paid,
    outstanding: row.outstanding,
    dueDate: row.due_date,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapStructure(row) {
  return {
    id: row.id,
    academicSessionId: row.academic_session_id,
    sessionName: row.session_name,
    classId: row.class_id,
    className: row.class_name,
    name: row.name,
    amount: row.amount,
    dueDate: row.due_date,
    billedStudents: row.billed_students ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cents(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}

export class FeesRepository {
  constructor({ pool }) {
    if (!pool || typeof pool.connect !== 'function') {
      throw new Error('A tenant PostgreSQL pool is required.');
    }
    this.pool = pool;
  }

  async validateStructureScope(client, academicSessionId, classId) {
    const session = await client.query(
      'SELECT 1 FROM academic_sessions WHERE id = $1',
      [academicSessionId],
    );
    if (!session.rows[0]) {
      throw domainError('ACADEMIC_SESSION_NOT_FOUND', 'The selected academic session was not found.');
    }
    if (classId) {
      const classRecord = await client.query(
        'SELECT 1 FROM classes WHERE id = $1 AND academic_session_id = $2',
        [classId, academicSessionId],
      );
      if (!classRecord.rows[0]) {
        throw domainError('INVALID_FEE_CLASS', 'The selected class does not belong to this academic session.');
      }
    }
  }

  async getStructure(structureId, client = this.pool) {
    const result = await client.query(
      `SELECT fs.id, fs.academic_session_id, a.name AS session_name,
              fs.class_id, c.name AS class_name, fs.name, fs.amount, fs.due_date,
              fs.created_at, fs.updated_at,
              (SELECT count(*)::int FROM student_fees sf WHERE sf.fee_structure_id = fs.id) AS billed_students
       FROM fee_structures fs
       INNER JOIN academic_sessions a ON a.id = fs.academic_session_id
       LEFT JOIN classes c ON c.id = fs.class_id
       WHERE fs.id = $1`,
      [structureId],
    );
    return result.rows[0] ? mapStructure(result.rows[0]) : null;
  }

  async listStructures(filters) {
    const values = [
      filters.sessionId ?? null,
      filters.classId ?? null,
      filters.q ? `%${filters.q}%` : null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::uuid IS NULL OR fs.academic_session_id = $1)
      AND ($2::uuid IS NULL OR fs.class_id = $2)
      AND ($3::text IS NULL OR fs.name ILIKE $3)`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT fs.id, fs.academic_session_id, a.name AS session_name,
                fs.class_id, c.name AS class_name, fs.name, fs.amount, fs.due_date,
                fs.created_at, fs.updated_at,
                (SELECT count(*)::int FROM student_fees sf WHERE sf.fee_structure_id = fs.id) AS billed_students
         FROM fee_structures fs
         INNER JOIN academic_sessions a ON a.id = fs.academic_session_id
         LEFT JOIN classes c ON c.id = fs.class_id
         WHERE ${where}
         ORDER BY a.start_date DESC, c.name NULLS FIRST, fs.name
         LIMIT $4 OFFSET $5`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total FROM fee_structures fs WHERE ${where}`,
        values.slice(0, 3),
      ),
    ]);
    return {
      items: items.rows.map(mapStructure),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async options() {
    const [sessions, classes] = await Promise.all([
      this.pool.query(
        `SELECT id, name, start_date, end_date, is_current
         FROM academic_sessions
         ORDER BY start_date DESC, name`,
      ),
      this.pool.query(
        `SELECT c.id, c.academic_session_id, c.name, a.name AS session_name
         FROM classes c
         INNER JOIN academic_sessions a ON a.id = c.academic_session_id
         ORDER BY a.start_date DESC, c.name`,
      ),
    ]);
    return {
      sessions: sessions.rows.map((row) => ({
        id: row.id,
        name: row.name,
        startDate: row.start_date,
        endDate: row.end_date,
        isCurrent: row.is_current,
      })),
      classes: classes.rows.map((row) => ({
        id: row.id,
        academicSessionId: row.academic_session_id,
        name: row.name,
        sessionName: row.session_name,
      })),
    };
  }

  async createStructure(input, actor) {
    return transaction(this.pool, async (client) => {
      await this.validateStructureScope(client, input.academicSessionId, input.classId);
      const result = await client.query(
        `INSERT INTO fee_structures (academic_session_id, class_id, name, amount, due_date)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [input.academicSessionId, input.classId ?? null, input.name, input.amount, input.dueDate ?? null],
      );
      await audit(client, actor, 'fee_structure.created', 'fee_structure', result.rows[0].id, {
        academicSessionId: input.academicSessionId,
        classId: input.classId ?? null,
      });
      return this.getStructure(result.rows[0].id, client);
    });
  }

  async updateStructure(structureId, changes, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id, name, amount, due_date FROM fee_structures WHERE id = $1 FOR UPDATE',
        [structureId],
      );
      if (!current.rows[0]) return null;
      const structure = current.rows[0];
      await client.query(
        `UPDATE fee_structures
         SET name = $2, amount = $3, due_date = $4, updated_at = now()
         WHERE id = $1`,
        [
          structureId,
          changes.name ?? structure.name,
          changes.amount ?? structure.amount,
          Object.hasOwn(changes, 'dueDate') ? changes.dueDate : structure.due_date,
        ],
      );
      await audit(client, actor, 'fee_structure.updated', 'fee_structure', structureId, {
        changedFields: Object.keys(changes),
      });
      return this.getStructure(structureId, client);
    });
  }

  async deleteStructure(structureId, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query('SELECT id FROM fee_structures WHERE id = $1 FOR UPDATE', [structureId]);
      if (!current.rows[0]) return null;
      await client.query('DELETE FROM fee_structures WHERE id = $1', [structureId]);
      await audit(client, actor, 'fee_structure.deleted', 'fee_structure', structureId);
      return { id: structureId };
    });
  }

  async eligibleStudents(filters) {
    const structureResult = await this.pool.query(
      'SELECT academic_session_id, class_id FROM fee_structures WHERE id = $1',
      [filters.feeStructureId],
    );
    if (!structureResult.rows[0]) return null;
    const structure = structureResult.rows[0];
    const values = [
      structure.academic_session_id,
      structure.class_id,
      filters.q ? `%${filters.q}%` : null,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `e.academic_session_id = $1 AND e.status = 'active'
      AND ($2::uuid IS NULL OR e.class_id = $2)
      AND ($3::text IS NULL OR u.full_name ILIKE $3 OR u.email ILIKE $3 OR sp.admission_number ILIKE $3)`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT u.id, u.full_name, u.email, sp.admission_number,
                e.class_id, c.name AS class_name, e.section_id, sec.name AS section_name
         FROM enrollments e
         INNER JOIN users u ON u.id = e.student_id AND u.role = 'student' AND u.is_active = true
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         INNER JOIN classes c ON c.id = e.class_id
         INNER JOIN sections sec ON sec.id = e.section_id
         WHERE ${where}
         ORDER BY u.full_name
         LIMIT $4 OFFSET $5`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total
         FROM enrollments e
         INNER JOIN users u ON u.id = e.student_id AND u.role = 'student' AND u.is_active = true
         INNER JOIN student_profiles sp ON sp.user_id = u.id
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
      })),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async getFee(feeId, client = this.pool) {
    const result = await client.query(
      `SELECT sf.id, sf.student_id, u.full_name AS student_name, u.email AS student_email,
              sp.admission_number, sf.fee_structure_id, fs.name AS fee_name,
              sf.academic_session_id, a.name AS session_name,
              sf.class_id, c.name AS class_name, sf.amount_due, sf.amount_paid,
              (sf.amount_due - sf.amount_paid)::numeric(12, 2) AS outstanding,
              sf.due_date, ${feeStatus} AS status, sf.created_at
       FROM student_fees sf
       INNER JOIN users u ON u.id = sf.student_id
       INNER JOIN student_profiles sp ON sp.user_id = u.id
       INNER JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       INNER JOIN academic_sessions a ON a.id = sf.academic_session_id
       LEFT JOIN classes c ON c.id = sf.class_id
       WHERE sf.id = $1`,
      [feeId],
    );
    return result.rows[0] ? mapFee(result.rows[0]) : null;
  }

  async listFees(filters) {
    const values = [
      filters.sessionId ?? null,
      filters.classId ?? null,
      filters.q ? `%${filters.q}%` : null,
      filters.dueAfter ?? null,
      filters.dueBefore ?? null,
      filters.status,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ];
    const where = `($1::uuid IS NULL OR sf.academic_session_id = $1)
      AND ($2::uuid IS NULL OR sf.class_id = $2)
      AND ($3::text IS NULL OR u.full_name ILIKE $3 OR u.email ILIKE $3
        OR sp.admission_number ILIKE $3 OR fs.name ILIKE $3)
      AND ($4::date IS NULL OR sf.due_date >= $4)
      AND ($5::date IS NULL OR sf.due_date <= $5)
      AND ($6::text = 'all' OR (${feeStatus}) = $6)`;
    const joins = `FROM student_fees sf
      INNER JOIN users u ON u.id = sf.student_id
      INNER JOIN student_profiles sp ON sp.user_id = u.id
      INNER JOIN fee_structures fs ON fs.id = sf.fee_structure_id
      INNER JOIN academic_sessions a ON a.id = sf.academic_session_id
      LEFT JOIN classes c ON c.id = sf.class_id`;
    const [items, count] = await Promise.all([
      this.pool.query(
        `SELECT sf.id, sf.student_id, u.full_name AS student_name, u.email AS student_email,
                sp.admission_number, sf.fee_structure_id, fs.name AS fee_name,
                sf.academic_session_id, a.name AS session_name,
                sf.class_id, c.name AS class_name, sf.amount_due, sf.amount_paid,
                (sf.amount_due - sf.amount_paid)::numeric(12, 2) AS outstanding,
                sf.due_date, ${feeStatus} AS status, sf.created_at
         ${joins}
         WHERE ${where}
         ORDER BY sf.due_date NULLS LAST, u.full_name, fs.name
         LIMIT $7 OFFSET $8`,
        values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS total ${joins} WHERE ${where}`,
        values.slice(0, 6),
      ),
    ]);
    return {
      items: items.rows.map(mapFee),
      total: count.rows[0].total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async generateForStudent(input, actor) {
    return transaction(this.pool, async (client) => {
      const structureResult = await client.query(
        `SELECT id, academic_session_id, class_id, amount, due_date
         FROM fee_structures WHERE id = $1 FOR SHARE`,
        [input.feeStructureId],
      );
      if (!structureResult.rows[0]) return null;
      const structure = structureResult.rows[0];
      const existing = await client.query(
        'SELECT id FROM student_fees WHERE student_id = $1 AND fee_structure_id = $2',
        [input.studentId, structure.id],
      );
      if (existing.rows[0]) {
        return { ...(await this.getFee(existing.rows[0].id, client)), created: false };
      }
      const enrollment = await client.query(
        `SELECT e.class_id
         FROM enrollments e
         INNER JOIN users u ON u.id = e.student_id AND u.role = 'student' AND u.is_active = true
         WHERE e.student_id = $1 AND e.academic_session_id = $2 AND e.status = 'active'
           AND ($3::uuid IS NULL OR e.class_id = $3)
         FOR SHARE OF e`,
        [input.studentId, structure.academic_session_id, structure.class_id],
      );
      if (!enrollment.rows[0]) {
        throw domainError('STUDENT_NOT_ENROLLED', 'The student is not actively enrolled in this fee structure’s session and class.');
      }
      const result = await client.query(
        `INSERT INTO student_fees
           (student_id, fee_structure_id, amount_due, due_date, academic_session_id, class_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (student_id, fee_structure_id) DO NOTHING
         RETURNING id`,
        [
          input.studentId,
          structure.id,
          structure.amount,
          structure.due_date,
          structure.academic_session_id,
          enrollment.rows[0].class_id,
        ],
      );
      const created = result.rowCount === 1;
      const feeId = created
        ? result.rows[0].id
        : (await client.query(
          'SELECT id FROM student_fees WHERE student_id = $1 AND fee_structure_id = $2',
          [input.studentId, structure.id],
        )).rows[0].id;
      await audit(client, actor, 'student_fee.generated', 'student_fee', feeId, {
        feeStructureId: structure.id,
        studentId: input.studentId,
        created,
      });
      return { ...(await this.getFee(feeId, client)), created };
    });
  }

  async generateBulk(input, actor) {
    return transaction(this.pool, async (client) => {
      const structure = await client.query(
        'SELECT id, academic_session_id, class_id, amount, due_date FROM fee_structures WHERE id = $1 FOR SHARE',
        [input.feeStructureId],
      );
      if (!structure.rows[0]) return null;
      const feeStructure = structure.rows[0];
      const inserted = await client.query(
        `INSERT INTO student_fees
           (student_id, fee_structure_id, amount_due, due_date, academic_session_id, class_id)
         SELECT e.student_id, fs.id, fs.amount, fs.due_date, fs.academic_session_id, e.class_id
         FROM enrollments e
         INNER JOIN users u ON u.id = e.student_id AND u.role = 'student' AND u.is_active = true
         INNER JOIN fee_structures fs ON fs.id = $1
         WHERE e.academic_session_id = fs.academic_session_id AND e.status = 'active'
           AND (fs.class_id IS NULL OR e.class_id = fs.class_id)
         ON CONFLICT (student_id, fee_structure_id) DO NOTHING
         RETURNING id`,
        [feeStructure.id],
      );
      await audit(client, actor, 'student_fees.bulk_generated', 'fee_structure', feeStructure.id, {
        createdCount: inserted.rowCount,
      });
      return { feeStructureId: feeStructure.id, createdCount: inserted.rowCount };
    });
  }

  async generateForClass(input, actor) {
    return transaction(this.pool, async (client) => {
      const structureResult = await client.query(
        'SELECT id, academic_session_id, class_id, amount, due_date FROM fee_structures WHERE id = $1 FOR SHARE',
        [input.feeStructureId],
      );
      if (!structureResult.rows[0]) return null;
      const structure = structureResult.rows[0];
      if (structure.class_id && structure.class_id.toLowerCase() !== input.classId.toLowerCase()) {
        throw domainError('FEE_STRUCTURE_CLASS_MISMATCH', 'This fee structure is limited to a different class.');
      }
      const classRecord = await client.query(
        'SELECT id FROM classes WHERE id = $1 AND academic_session_id = $2',
        [input.classId, structure.academic_session_id],
      );
      if (!classRecord.rows[0]) {
        throw domainError('INVALID_FEE_CLASS', 'The selected class does not belong to this fee structure’s academic session.');
      }
      const inserted = await client.query(
        `INSERT INTO student_fees
           (student_id, fee_structure_id, amount_due, due_date, academic_session_id, class_id)
         SELECT e.student_id, fs.id, fs.amount, fs.due_date, fs.academic_session_id, e.class_id
         FROM enrollments e
         INNER JOIN users u ON u.id = e.student_id AND u.role = 'student' AND u.is_active = true
         INNER JOIN fee_structures fs ON fs.id = $1
         WHERE e.class_id = $2 AND e.academic_session_id = fs.academic_session_id AND e.status = 'active'
         ON CONFLICT (student_id, fee_structure_id) DO NOTHING
         RETURNING id`,
        [structure.id, input.classId],
      );
      await audit(client, actor, 'student_fees.class_generated', 'fee_structure', structure.id, {
        classId: input.classId,
        createdCount: inserted.rowCount,
      });
      return {
        feeStructureId: structure.id,
        classId: input.classId,
        createdCount: inserted.rowCount,
      };
    });
  }

  async recordPayment(feeId, input, actor) {
    return transaction(this.pool, async (client) => {
      const current = await client.query(
        'SELECT id, amount_due, amount_paid FROM student_fees WHERE id = $1 FOR UPDATE',
        [feeId],
      );
      if (!current.rows[0]) return null;
      const fee = current.rows[0];
      if (cents(input.amount) > cents(fee.amount_due) - cents(fee.amount_paid)) {
        throw domainError('PAYMENT_EXCEEDS_BALANCE', 'Payment exceeds the outstanding fee balance.');
      }
      const payment = await client.query(
        `INSERT INTO fee_payments
           (student_fee_id, amount, payment_method, transaction_reference, received_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, amount, payment_method, transaction_reference, paid_at, received_by`,
        [
          feeId,
          input.amount,
          input.paymentMethod,
          input.transactionReference ?? null,
          actor.user.scope === 'school' ? actor.user.id : null,
        ],
      );
      await client.query(
        'UPDATE student_fees SET amount_paid = amount_paid + $2, updated_at = now() WHERE id = $1',
        [feeId, input.amount],
      );
      await audit(client, actor, 'fee.payment_recorded', 'student_fee', feeId, {
        paymentId: payment.rows[0].id,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
      });
      return {
        fee: await this.getFee(feeId, client),
        payment: {
          id: payment.rows[0].id,
          amount: payment.rows[0].amount,
          paymentMethod: payment.rows[0].payment_method,
          transactionReference: payment.rows[0].transaction_reference,
          paidAt: payment.rows[0].paid_at,
          receivedBy: payment.rows[0].received_by,
        },
      };
    });
  }

  async paymentHistory(feeId) {
    const fee = await this.pool.query('SELECT id FROM student_fees WHERE id = $1', [feeId]);
    if (!fee.rows[0]) return null;
    const result = await this.pool.query(
      `SELECT p.id, p.amount, p.payment_method, p.transaction_reference,
              p.paid_at, p.received_by, u.full_name AS receiver_name
       FROM fee_payments p
       LEFT JOIN users u ON u.id = p.received_by
       WHERE p.student_fee_id = $1
       ORDER BY p.paid_at DESC, p.created_at DESC`,
      [feeId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      amount: row.amount,
      paymentMethod: row.payment_method,
      transactionReference: row.transaction_reference,
      paidAt: row.paid_at,
      receivedBy: row.received_by,
      receiverName: row.receiver_name,
    }));
  }

  async report(filters) {
    const values = [filters.sessionId ?? null, filters.classId ?? null];
    const where = `($1::uuid IS NULL OR sf.academic_session_id = $1)
      AND ($2::uuid IS NULL OR sf.class_id = $2)`;
    const result = await this.pool.query(
      `SELECT ${feeStatus} AS status,
              count(*)::int AS fee_count,
              COALESCE(sum(sf.amount_due), 0)::numeric AS amount_due,
              COALESCE(sum(sf.amount_paid), 0)::numeric AS amount_paid,
              COALESCE(sum(sf.amount_due - sf.amount_paid), 0)::numeric AS outstanding
       FROM student_fees sf
       WHERE ${where}
       GROUP BY status`,
      values,
    );
    const byStatus = {
      pending: { count: 0, amountDue: '0.00', amountPaid: '0.00', outstanding: '0.00' },
      partial: { count: 0, amountDue: '0.00', amountPaid: '0.00', outstanding: '0.00' },
      paid: { count: 0, amountDue: '0.00', amountPaid: '0.00', outstanding: '0.00' },
    };
    let totalCount = 0;
    let totalDue = 0n;
    let totalPaid = 0n;
    let totalOutstanding = 0n;
    for (const row of result.rows) {
      byStatus[row.status] = {
        count: row.fee_count,
        amountDue: row.amount_due,
        amountPaid: row.amount_paid,
        outstanding: row.outstanding,
      };
      totalCount += row.fee_count;
      totalDue += cents(row.amount_due);
      totalPaid += cents(row.amount_paid);
      totalOutstanding += cents(row.outstanding);
    }
    const formatCents = (amount) => `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
    return {
      totalCount,
      amountDue: formatCents(totalDue),
      amountPaid: formatCents(totalPaid),
      outstanding: formatCents(totalOutstanding),
      byStatus,
    };
  }
}
