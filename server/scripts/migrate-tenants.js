import { migrationPool, platformPool } from '../src/database/platformPool.js';
import { ensureTenantSchema, grantRuntimeAccess } from '../src/database/databaseProvisioner.js';
import { tenantMigrationsDirectory, runMigrations } from '../src/database/migrationRunner.js';
import { TenantPoolManager, validateTenantSchemaName } from '../src/database/tenantPoolManager.js';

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
  const schoolResult = await platformPool.query(
    `SELECT schema_name FROM schools
     WHERE lower(school_code) = lower($1) AND is_active = true`,
    [schoolCode],
  );
  if (!schoolResult.rows[0]) {
    throw new Error(`No active registered school matches code "${schoolCode}".`);
  }
  const schemaName = validateTenantSchemaName(schoolResult.rows[0].schema_name);
  const result = await ensureTenantSchema(schemaName);
  const tenantPool = tenantPools.createMigrationPool(schemaName);
  console.log(
    `Tenant schema ${schemaName} ${result.created ? 'created' : 'already exists'}.`,
  );

  const migrationResult = await runMigrations(tenantPool, {
    directory: tenantMigrationsDirectory,
    scope: schemaName,
  });
  await grantRuntimeAccess(tenantPool, schemaName);
  console.log(
    `Tenant migrations complete for ${schemaName}: ${migrationResult.applied.length} applied, ${migrationResult.upToDate} already applied.`,
  );
} catch (error) {
  console.error('Tenant database migration failed:', error);
  process.exitCode = 1;
} finally {
  await tenantPools.close();
  await Promise.all([platformPool.end(), migrationPool.end()]);
}
