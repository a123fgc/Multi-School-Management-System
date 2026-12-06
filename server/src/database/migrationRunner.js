import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));

export const platformMigrationsDirectory = path.join(repositoryRoot, 'database', 'platform');
export const tenantMigrationsDirectory = path.join(repositoryRoot, 'database', 'tenant');

export async function runMigrations(databasePool, { directory, scope }) {
  if (!databasePool || typeof databasePool.connect !== 'function') {
    throw new Error('A PostgreSQL pool is required to run migrations.');
  }
  if (typeof directory !== 'string' || !directory || typeof scope !== 'string' || !scope) {
    throw new Error('A migration directory and non-empty scope are required.');
  }

  const filenames = (await readdir(directory))
    .filter((filename) => filename.endsWith('.sql'))
    .sort();
  if (filenames.length === 0) {
    throw new Error(`No SQL migrations found in ${directory}.`);
  }

  const migrations = await Promise.all(filenames.map(async (filename) => {
    const sql = await readFile(path.join(directory, filename), 'utf8');
    if (!sql.trim()) {
      throw new Error(`Migration ${filename} is empty.`);
    }

    return {
      name: filename,
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    };
  }));

  const client = await databasePool.connect();
  let lockAcquired = false;

  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [`school-management:migrations:${scope}`]);
    lockAcquired = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name text PRIMARY KEY,
        checksum char(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const applied = [];
    for (const migration of migrations) {
      const existing = await client.query(
        'SELECT checksum FROM _migrations WHERE name = $1',
        [migration.name],
      );

      if (existing.rowCount > 0) {
        if (existing.rows[0].checksum.trim() !== migration.checksum) {
          throw new Error(
            `Applied migration ${migration.name} has changed. Create a new migration instead of editing it.`,
          );
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO _migrations (name, checksum) VALUES ($1, $2)',
          [migration.name, migration.checksum],
        );
        await client.query('COMMIT');
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            `Migration ${migration.name} failed and its transaction could not be rolled back.`,
          );
        }
        throw error;
      }

      applied.push(migration.name);
    }

    return { applied, upToDate: migrations.length - applied.length };
  } finally {
    try {
      if (lockAcquired) {
        await client.query(
          'SELECT pg_advisory_unlock(hashtext($1))',
          [`school-management:migrations:${scope}`],
        );
      }
    } finally {
      client.release();
    }
  }
}
