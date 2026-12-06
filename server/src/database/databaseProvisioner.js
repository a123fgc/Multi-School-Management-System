import { env } from '../config/env.js';
import {
  tenantDatabaseNameFromSchoolCode,
  validateTenantDatabaseName,
} from './tenantPoolManager.js';
import { adminPool } from './platformPool.js';

const GENERAL_DATABASE_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

function validateProvisionedDatabaseName(databaseName) {
  if (databaseName === env.database.database) {
    if (!GENERAL_DATABASE_PATTERN.test(databaseName)) {
      throw new Error('Configured platform database name is invalid.');
    }
    return databaseName;
  }

  return validateTenantDatabaseName(databaseName);
}

function quoteIdentifier(identifier) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

export async function ensureDatabase(databaseName, { administrationPool = adminPool } = {}) {
  const safeName = validateProvisionedDatabaseName(databaseName);
  const client = await administrationPool.connect();
  const lockKey = `school-management:database:${safeName}`;
  let lockAcquired = false;

  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
    lockAcquired = true;

    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [safeName],
    );
    if (existing.rowCount > 0) {
      return { databaseName: safeName, created: false };
    }

    try {
      await client.query(`CREATE DATABASE ${quoteIdentifier(safeName)}`);
      return { databaseName: safeName, created: true };
    } catch (error) {
      if (error.code === '42P04') {
        return { databaseName: safeName, created: false };
      }
      throw error;
    }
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

export function ensurePlatformDatabase() {
  return ensureDatabase(env.database.database);
}

export async function ensureTenantDatabase(schoolCode) {
  const databaseName = tenantDatabaseNameFromSchoolCode(schoolCode);
  const result = await ensureDatabase(databaseName);
  return { ...result, databaseName };
}
