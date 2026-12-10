import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

function poolOptions(databaseUrl = env.databaseUrl, database = env.database.database, options = {}) {
  const commonOptions = {
    max: env.database.max,
    idleTimeoutMillis: env.database.idleTimeoutMillis,
    connectionTimeoutMillis: env.database.connectionTimeoutMillis,
  };

  if (databaseUrl) {
    const connectionUrl = new URL(databaseUrl);
    connectionUrl.pathname = `/${encodeURIComponent(database)}`;

    return new Pool({
      ...commonOptions,
      ...options,
      connectionString: connectionUrl.toString(),
      ...(env.database.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
  }

  return new Pool({
    ...commonOptions,
    host: env.database.host,
    port: env.database.port,
    database,
    user: env.database.user,
    password: env.database.password,
    ...options,
    ...(env.database.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  });
}

export function createDatabasePool(database = env.database.database) {
  return poolOptions(env.databaseUrl, database);
}

export function createMigrationDatabasePool(database = env.database.database) {
  return poolOptions(env.migrationDatabaseUrl ?? env.databaseUrl, database);
}

export function createTenantPool(schemaName) {
  if (typeof schemaName !== 'string' || !/^tenant_[a-z0-9_]{1,56}$/.test(schemaName)) {
    throw new Error('Invalid tenant schema name.');
  }
  const options = `-c search_path=${schemaName},public -c app.tenant_schema=${schemaName}`;
  return poolOptions(env.databaseUrl, env.database.database, { options });
}

export function createTenantMigrationPool(schemaName) {
  if (typeof schemaName !== 'string' || !/^tenant_[a-z0-9_]{1,56}$/.test(schemaName)) {
    throw new Error('Invalid tenant schema name.');
  }
  const options = `-c search_path=${schemaName},public -c app.tenant_schema=${schemaName}`;
  return poolOptions(
    env.migrationDatabaseUrl ?? env.databaseUrl,
    env.database.database,
    { options },
  );
}

export const pool = createDatabasePool();

pool.on('error', (error) => {
  console.error('Unexpected platform PostgreSQL pool error:', error);
});

export async function checkDatabaseConnection() {
  await pool.query('SELECT 1');
  if (env.nodeEnv === 'production') {
    const result = await pool.query(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    );
    if (!result.rows[0] || result.rows[0].rolsuper || result.rows[0].rolbypassrls) {
      throw new Error('The production application database role must not bypass row-level security.');
    }
  }
}
