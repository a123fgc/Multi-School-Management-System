import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureTenantSchema } from '../src/database/databaseProvisioner.js';
import { runMigrations } from '../src/database/migrationRunner.js';
import {
  TenantPoolManager,
  tenantSchemaNameFromSchoolCode,
  validateTenantSchemaName,
} from '../src/database/tenantPoolManager.js';

class FakeMigrationPool {
  constructor({ failOnSql } = {}) {
    this.applied = new Map();
    this.statements = [];
    this.failOnSql = failOnSql;
    this.client = {
      query: async (sql, values = []) => {
        this.statements.push(sql);

        if (sql.startsWith('SELECT checksum FROM _migrations')) {
          const checksum = this.applied.get(values[0]);
          return checksum
            ? { rowCount: 1, rows: [{ checksum }] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.startsWith('INSERT INTO _migrations')) {
          this.applied.set(values[0], values[1]);
          return { rowCount: 1, rows: [] };
        }
        if (sql === this.failOnSql) {
          throw new Error('simulated migration failure');
        }

        return { rowCount: 0, rows: [] };
      },
      release: () => {},
    };
  }

  async connect() {
    return this.client;
  }
}

class FakeAdminPool {
  constructor(existingSchemas = []) {
    this.schemas = new Set(existingSchemas);
    this.statements = [];
    this.connectCount = 0;
  }

  async connect() {
    this.connectCount += 1;
    return {
      query: async (sql, values = []) => {
        this.statements.push(sql);
        if (sql.startsWith('SELECT 1 FROM pg_namespace')) {
          const exists = this.schemas.has(values[0]);
          return { rowCount: exists ? 1 : 0, rows: exists ? [{ '?column?': 1 }] : [] };
        }
        const createMatch = sql.match(/^CREATE SCHEMA "([a-zA-Z0-9_]+)"$/);
        if (createMatch) {
          this.schemas.add(createMatch[1]);
          return { rowCount: 0, rows: [] };
        }
        return { rowCount: 0, rows: [] };
      },
      release: () => {},
    };
  }
}

test('validates tenant schema identifiers and derives stable names from school codes', () => {
  const firstSchema = tenantSchemaNameFromSchoolCode('North-01');
  assert.match(firstSchema, /^tenant_north_01_[a-f0-9]{12}$/);
  assert.notEqual(
    tenantSchemaNameFromSchoolCode('north-01'),
    tenantSchemaNameFromSchoolCode('north_01'),
  );
  assert.equal(validateTenantSchemaName(firstSchema), firstSchema);
  assert.throws(() => validateTenantSchemaName('tenant_a"; DROP SCHEMA public;--'));
  assert.throws(() => tenantSchemaNameFromSchoolCode('../school'));
  assert.throws(() => tenantSchemaNameFromSchoolCode(`a${'b'.repeat(52)}`));
});

test('creates a tenant schema with a quoted identifier and is idempotent', async () => {
  const administrationPool = new FakeAdminPool();
  const created = await ensureTenantSchema('tenant_north_01_0123456789ab', { administrationPool });
  const existing = await ensureTenantSchema('tenant_north_01_0123456789ab', { administrationPool });

  assert.deepEqual(created, { schemaName: 'tenant_north_01_0123456789ab', created: true });
  assert.deepEqual(existing, { schemaName: 'tenant_north_01_0123456789ab', created: false });
  assert.ok(administrationPool.statements.includes('CREATE SCHEMA "tenant_north_01_0123456789ab"'));
});

test('rejects unsafe tenant schemas before acquiring an admin connection', async () => {
  const administrationPool = new FakeAdminPool();

  await assert.rejects(
    ensureTenantSchema('tenant_north"; DROP SCHEMA public;--', { administrationPool }),
    /Invalid tenant schema name/,
  );
  assert.equal(administrationPool.connectCount, 0);
});

test('runs SQL migrations in lexical order and safely skips applied checksums', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sms-migrations-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, '002_second.sql'), 'SELECT 2;');
  await writeFile(path.join(directory, '001_first.sql'), 'SELECT 1;');
  const pool = new FakeMigrationPool();

  const firstRun = await runMigrations(pool, { directory, scope: 'test-db' });
  const secondRun = await runMigrations(pool, { directory, scope: 'test-db' });

  assert.deepEqual(firstRun, { applied: ['001_first.sql', '002_second.sql'], upToDate: 0 });
  assert.deepEqual(secondRun, { applied: [], upToDate: 2 });
  assert.equal(pool.statements.filter((statement) => statement === 'SELECT 1;').length, 1);
});

test('detects changed applied migrations and rolls back failed SQL', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sms-migrations-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, '001_initial.sql');
  const pool = new FakeMigrationPool({ failOnSql: 'INVALID SQL;' });

  await writeFile(filename, 'SELECT 1;');
  await runMigrations(pool, { directory, scope: 'test-db' });
  await writeFile(filename, 'SELECT 2;');
  await assert.rejects(
    runMigrations(pool, { directory, scope: 'test-db' }),
    /has changed/,
  );

  const failingDirectory = await mkdtemp(path.join(tmpdir(), 'sms-migrations-fail-'));
  t.after(() => rm(failingDirectory, { recursive: true, force: true }));
  await writeFile(path.join(failingDirectory, '001_failing.sql'), 'INVALID SQL;');
  await assert.rejects(
    runMigrations(pool, { directory: failingDirectory, scope: 'failing-db' }),
    /simulated migration failure/,
  );
  assert.ok(pool.statements.includes('ROLLBACK'));
});

test('tenant pool manager validates names, evicts least-recent idle pools, and closes pools', async () => {
  const ended = [];
  const manager = new TenantPoolManager({
    maxPools: 1,
    idleTimeoutMillis: 100000,
    sweepIntervalMillis: 100000,
    poolFactory: (databaseName) => ({
      databaseName,
      totalCount: 0,
      idleCount: 0,
      waitingCount: 0,
      on: () => {},
      end: async () => ended.push(databaseName),
    }),
  });

  try {
    const first = await manager.getPool('tenant_first_0123456789ab');
    const second = await manager.getPool('tenant_second_0123456789ab');

    assert.equal(first.databaseName, 'tenant_first_0123456789ab');
    assert.deepEqual(ended, ['tenant_first_0123456789ab']);
    assert.equal(second.databaseName, 'tenant_second_0123456789ab');
    assert.throws(() => manager.getPool('invalid_name'), /Invalid tenant schema name/);
    await manager.close();
    assert.deepEqual(ended, ['tenant_first_0123456789ab', 'tenant_second_0123456789ab']);
  } finally {
    await manager.close();
  }
});

test('tenant pool manager does not evict checked-out pools', async () => {
  const manager = new TenantPoolManager({
    maxPools: 1,
    idleTimeoutMillis: 1,
    sweepIntervalMillis: 100000,
    poolFactory: (databaseName) => ({
      databaseName,
      totalCount: 1,
      idleCount: 0,
      waitingCount: 0,
      on: () => {},
      end: async () => {},
    }),
  });

  try {
    await manager.getPool('tenant_busy_0123456789ab');
    const entry = manager.pools.get('tenant_busy_0123456789ab');
    entry.lastUsedAt = 0;
    await manager.evictExpiredPools(Date.now());

    assert.equal(manager.pools.has('tenant_busy_0123456789ab'), true);
    await assert.rejects(
      manager.getPool('tenant_other_0123456789ab'),
      /no idle pool can be safely evicted/,
    );
  } finally {
    await manager.close();
  }
});
