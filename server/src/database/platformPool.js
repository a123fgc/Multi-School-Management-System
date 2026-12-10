import { createDatabasePool, createMigrationDatabasePool, pool } from '../config/database.js';
import { env } from '../config/env.js';

export const platformPool = pool;
export const migrationPool = createMigrationDatabasePool(env.database.database);
export const adminPool = createDatabasePool(env.database.adminDatabase);

adminPool.on('error', (error) => {
  console.error('Unexpected PostgreSQL administration pool error:', error);
});
