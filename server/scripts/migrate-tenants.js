import { adminPool, platformPool } from '../src/database/platformPool.js';
import { ensureTenantDatabase } from '../src/database/databaseProvisioner.js';
import { tenantMigrationsDirectory, runMigrations } from '../src/database/migrationRunner.js';
import { TenantPoolManager } from '../src/database/tenantPoolManager.js';

function readSchoolCode() {
  const index = process.argv.indexOf('--school-code');
  const schoolCode = index >= 0 ? process.argv[index + 1] : undefined;

  if (!schoolCode) {
    throw new Error('Provide a school code: npm run db:migrate:tenant -- --school-code SCHOOL_CODE');
  }

  return schoolCode;
}

const tenantPools = new TenantPoolManager();

try {
  const schoolCode = readSchoolCode();
  const result = await ensureTenantDatabase(schoolCode);
  const tenantPool = await tenantPools.getPool(result.databaseName);
  console.log(
    `Tenant database ${result.databaseName} ${result.created ? 'created' : 'already exists'}.`,
  );

  const migrationResult = await runMigrations(tenantPool, {
    directory: tenantMigrationsDirectory,
    scope: result.databaseName,
  });
  console.log(
    `Tenant migrations complete for ${result.databaseName}: ${migrationResult.applied.length} applied, ${migrationResult.upToDate} already applied.`,
  );
} catch (error) {
  console.error('Tenant database migration failed:', error);
  process.exitCode = 1;
} finally {
  await tenantPools.close();
  await Promise.all([platformPool.end(), adminPool.end()]);
}
