import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthRepository } from '../src/modules/auth/auth.repository.js';
import { SuperAdminRepository } from '../src/modules/super-admin/super-admin.repository.js';

test('school-code input remains a bound SQL parameter', async () => {
  const calls = [];
  const repository = new AuthRepository({
    platformDatabasePool: {
      async query(sql, values) {
        calls.push({ sql, values });
        return { rows: [], rowCount: 0 };
      },
    },
    tenantPools: {},
  });
  const injection = "' OR 1=1; DROP TABLE schools; --";

  await repository.getSchoolByCode(injection);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].sql.includes(injection), false);
  assert.ok(calls[0].values.includes(injection));
});

test('search filters remain bound SQL parameters', async () => {
  const calls = [];
  const repository = new SuperAdminRepository({
    platformDatabasePool: {
      async query(sql, values) {
        calls.push({ sql, values });
        return sql.includes('count(*)::int AS total')
          ? { rows: [{ total: 0 }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      },
    },
    administrationPool: {},
    tenantPools: {},
  });
  const injection = "' OR 1=1; DROP TABLE platform_users; --";

  await repository.listAdmins({ page: 1, pageSize: 20, q: injection, status: 'all' });

  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.sql.includes(injection), false);
    assert.ok(call.values.includes(injection));
  }
});
