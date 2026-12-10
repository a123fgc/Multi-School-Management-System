import assert from 'node:assert/strict';
import test from 'node:test';
import {
  announcementInputSchema,
  announcementUpdateSchema,
  reportQuerySchema,
  schoolSettingsSchema,
} from '../src/modules/phase10/phase10.schema.js';
import { Phase10Repository } from '../src/modules/phase10/phase10.repository.js';
import { Phase10Service } from '../src/modules/phase10/phase10.service.js';
import { principalPermissionsSchema } from '../src/modules/school-management/school-management.schema.js';
import { AuthError } from '../src/utils/authError.js';

const uuid = '00000000-0000-4000-8000-000000000001';

test('announcement inputs constrain audience, content, and expiry', () => {
  const valid = {
    title: 'School holiday',
    body: 'The school is closed on Monday.',
    audience: 'students',
    expiresAt: '2026-12-31T12:00:00.000Z',
  };
  assert.equal(announcementInputSchema.safeParse(valid).success, true);
  assert.equal(announcementInputSchema.safeParse({ ...valid, audience: 'parents' }).success, false);
  assert.equal(announcementInputSchema.safeParse({ ...valid, unexpected: true }).success, false);
  assert.equal(announcementUpdateSchema.safeParse({}).success, false);
});

test('school settings allow only validated, bounded values', () => {
  const valid = {
    contactEmail: 'office@example.test',
    contactPhone: '+92 300 1234567',
    address: 'School Road',
    website: 'https://school.example.test',
    timezone: 'Asia/Karachi',
    currency: 'PKR',
    dateFormat: 'DD/MM/YYYY',
  };
  assert.equal(schoolSettingsSchema.safeParse(valid).success, true);
  assert.equal(schoolSettingsSchema.safeParse({ ...valid, timezone: 'Not/A_Timezone' }).success, false);
  assert.equal(schoolSettingsSchema.safeParse({ ...valid, role: 'admin' }).success, false);
});

test('principal announcement permission is explicit, and fee analytics remain permission-gated', async () => {
  assert.equal(principalPermissionsSchema.safeParse({ manageAnnouncements: true }).success, true);
  assert.equal(principalPermissionsSchema.safeParse({ manageAnnouncements: 'true' }).success, false);
  const financialAccess = [];
  const service = new Phase10Service({
    repositoryFactory: () => ({
      async getPrincipalPermissions() {
        return { manageFees: false };
      },
      async overview(options) {
        financialAccess.push(options.includeFinancials);
        return { pendingFees: options.includeFinancials ? { outstanding: '100.00' } : null };
      },
    }),
  });
  const principalResult = await service.overview({}, { role: 'principal' });
  const adminResult = await service.overview({}, { role: 'admin' });
  assert.equal(principalResult.pendingFees, null);
  assert.deepEqual(financialAccess, [false, true]);
  assert.equal(adminResult.pendingFees.outstanding, '100.00');
});

test('report query rejects invalid dates and ranges longer than 366 days', () => {
  assert.equal(reportQuerySchema.safeParse({ fromDate: '2026-02-30' }).success, false);
  assert.equal(reportQuerySchema.safeParse({
    fromDate: '2025-01-01',
    toDate: '2026-01-02',
  }).success, false);
  assert.equal(reportQuerySchema.safeParse({
    fromDate: '2026-01-01',
    toDate: '2026-12-31',
  }).success, true);
});

test('announcement reads are role and publication scoped; notification updates bind to owner', async () => {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('count(*)::int AS total FROM announcements')) {
        return { rows: [{ total: 0 }] };
      }
      if (sql.includes('FROM announcements a')) return { rows: [] };
      if (sql.includes('UPDATE notifications')) return { rows: [] };
      throw new Error('Unexpected query');
    },
  };
  const repository = new Phase10Repository({ pool });
  await repository.listAnnouncements({
    role: 'student', canManage: false, page: 1, pageSize: 20,
  });
  assert.match(calls[0].sql, /a\.published_at IS NOT NULL/);
  assert.match(calls[0].sql, /a\.audience IN \('all', \$1\)/);
  assert.deepEqual(calls[0].values, ['students']);
  const changed = await repository.markNotificationRead(uuid, 'student-user-id', true);
  assert.equal(changed, null);
  assert.match(calls[2].sql, /WHERE id = \$1 AND user_id = \$2/);
  assert.deepEqual(calls[2].values, [uuid, 'student-user-id', true]);
});

test('announcement service maps published-item conflicts to HTTP 409', async () => {
  const service = new Phase10Service({
    repositoryFactory: () => ({
      async updateAnnouncement() {
        throw Object.assign(new Error('Unpublish first.'), { code: 'ANNOUNCEMENT_MUST_BE_UNPUBLISHED' });
      },
    }),
  });
  await assert.rejects(
    service.updateAnnouncement({}, uuid, { title: 'Updated' }, {
      user: { id: uuid, role: 'admin', scope: 'platform' },
    }),
    (error) => error instanceof AuthError
      && error.statusCode === 409
      && error.code === 'ANNOUNCEMENT_MUST_BE_UNPUBLISHED',
  );
});
