import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureDatabase } from '../src/database/databaseProvisioner.js';
import { runMigrations } from '../src/database/migrationRunner.js';
import {
  TenantPoolManager,
  tenantDatabaseNameFromSchoolCode,
  validateTenantDatabaseName,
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
  constructor(existingDatabases = []) {
    this.databases = new Set(existingDatabases);
    this.statements = [];
    this.connectCount = 0;
  }

  async connect() {
    this.connectCount += 1;
    return {
      query: async (sql, values = []) => {
        this.statements.push(sql);
        if (sql.startsWith('SELECT 1 FROM pg_database')) {
          const exists = this.databases.has(values[0]);
          return { rowCount: exists ? 1 : 0, rows: exists ? [{ '?column?': 1 }] : [] };
        }
        const createMatch = sql.match(/^CREATE DATABASE "([a-zA-Z0-9_-]+)"$/);
        if (createMatch) {
          this.databases.add(createMatch[1]);
          return { rowCount: 0, rows: [] };
        }
        return { rowCount: 0, rows: [] };
      },
      release: () => {},
    };
  }
}

test('validates tenant database identifiers and derives names from school codes', () => {
  assert.equal(tenantDatabaseNameFromSchoolCode('North-01'), 'sms_school_north-01');
  assert.notEqual(
    tenantDatabaseNameFromSchoolCode('north-01'),
    tenantDatabaseNameFromSchoolCode('north_01'),
  );
  assert.equal(validateTenantDatabaseName('sms_school_school_01'), 'sms_school_school_01');
  assert.throws(() => validateTenantDatabaseName('sms_school_a"; DROP DATABASE postgres;--'));
  assert.throws(() => tenantDatabaseNameFromSchoolCode('../school'));
  assert.throws(() => tenantDatabaseNameFromSchoolCode(`a${'b'.repeat(52)}`));
});

test('creates a database with a quoted identifier and is idempotent', async () => {
  const administrationPool = new FakeAdminPool();
  const created = await ensureDatabase('sms_school_north_01', { administrationPool });
  const existing = await ensureDatabase('sms_school_north_01', { administrationPool });

  assert.deepEqual(created, { databaseName: 'sms_school_north_01', created: true });
  assert.deepEqual(existing, { databaseName: 'sms_school_north_01', created: false });
  assert.ok(administrationPool.statements.includes('CREATE DATABASE "sms_school_north_01"'));
});

test('rejects unsafe database names before acquiring an admin connection', async () => {
  const administrationPool = new FakeAdminPool();

  await assert.rejects(
    ensureDatabase('sms_school_x"; DROP DATABASE postgres;--', { administrationPool }),
    /Invalid tenant database name/,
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
    const first = await manager.getPool('sms_school_first');
    const second = await manager.getPool('sms_school_second');

    assert.equal(first.databaseName, 'sms_school_first');
    assert.deepEqual(ended, ['sms_school_first']);
    assert.equal(second.databaseName, 'sms_school_second');
    assert.throws(() => manager.getPool('invalid_name'), /Invalid tenant database name/);
    await manager.close();
    assert.deepEqual(ended, ['sms_school_first', 'sms_school_second']);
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
    await manager.getPool('sms_school_busy');
    const entry = manager.pools.get('sms_school_busy');
    entry.lastUsedAt = 0;
    await manager.evictExpiredPools(Date.now());

    assert.equal(manager.pools.has('sms_school_busy'), true);
    await assert.rejects(
      manager.getPool('sms_school_other'),
      /no idle pool can be safely evicted/,
    );
  } finally {
    await manager.close();
  }
});
