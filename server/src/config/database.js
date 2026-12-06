import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

export const pool = new Pool(
  env.databaseUrl
    ? {
        connectionString: env.databaseUrl,
        ssl: env.database.ssl ? { rejectUnauthorized: true } : false,
      }
    : {
        ...env.database,
        ssl: env.database.ssl ? { rejectUnauthorized: true } : false,
      },
);

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error);
});

export async function checkDatabaseConnection() {
  await pool.query('SELECT 1');
}
