import { adminPool, migrationPool } from '../src/database/platformPool.js';
import { ensurePlatformDatabase, grantRuntimeAccess } from '../src/database/databaseProvisioner.js';
import {
  platformMigrationsDirectory,
  runMigrations,
} from '../src/database/migrationRunner.js';

async function main() {
  const result = await ensurePlatformDatabase();
  console.log(
    `Platform database ${result.databaseName} ${result.created ? 'created' : 'already exists'}.`,
  );

  const migrationResult = await runMigrations(migrationPool, {
    directory: platformMigrationsDirectory,
    scope: result.databaseName,
  });
  await grantRuntimeAccess(migrationPool);
  console.log(
    `Platform migrations complete: ${migrationResult.applied.length} applied, ${migrationResult.upToDate} already applied.`,
  );
}

try {
  await main();
} catch (error) {
  console.error('Platform database migration failed:', error);
  process.exitCode = 1;
} finally {
  await Promise.all([migrationPool.end(), adminPool.end()]);
}
