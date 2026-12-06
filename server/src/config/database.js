import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

export function createDatabasePool(database = env.database.database) {
  const commonOptions = {
    max: env.database.max,
    idleTimeoutMillis: env.database.idleTimeoutMillis,
    connectionTimeoutMillis: env.database.connectionTimeoutMillis,
  };

  if (env.databaseUrl) {
    const connectionUrl = new URL(env.databaseUrl);
    connectionUrl.pathname = `/${encodeURIComponent(database)}`;

    return new Pool({
      ...commonOptions,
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
    ...(env.database.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  });
}

export const pool = createDatabasePool();

pool.on('error', (error) => {
  console.error('Unexpected platform PostgreSQL pool error:', error);
});

export async function checkDatabaseConnection() {
  await pool.query('SELECT 1');
}
