import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { platformPool } from '../src/database/platformPool.js';

const bootstrapSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  password: z.string()
    .min(12)
    .max(72)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72),
});

async function createInitialSuperAdmin() {
  const parsed = bootstrapSchema.safeParse({
    email: process.env.SUPER_ADMIN_EMAIL,
    fullName: process.env.SUPER_ADMIN_NAME,
    password: process.env.SUPER_ADMIN_PASSWORD,
  });
  if (!parsed.success) {
    throw new Error(
      'Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_NAME, and a password of at least 12 characters (maximum 72 UTF-8 bytes).',
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, env.auth.bcryptRounds);
  const client = await platformPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext('school-management:bootstrap-super-admin'))`,
    );
    const existing = await client.query(
      `SELECT 1 FROM platform_users WHERE role = 'super_admin' LIMIT 1`,
    );
    if (existing.rowCount > 0) {
      throw new Error('A Super Admin already exists. Use the authenticated platform API to manage accounts.');
    }

    const result = await client.query(
      `INSERT INTO platform_users (email, password_hash, full_name, role)
       VALUES ($1, $2, $3, 'super_admin')
       RETURNING id, email`,
      [parsed.data.email, passwordHash, parsed.data.fullName],
    );
    await client.query('COMMIT');
    console.log(`Initial Super Admin created: ${result.rows[0].email} (${result.rows[0].id}).`);
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Super Admin bootstrap and rollback failed.');
    }
    throw error;
  } finally {
    client.release();
  }
}

try {
  await createInitialSuperAdmin();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await platformPool.end();
}
