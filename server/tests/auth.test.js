import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import test from 'node:test';
import {
  changePasswordSchema,
  loginSchema,
} from '../src/modules/auth/auth.schema.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { AuthError } from '../src/utils/authError.js';
import { authorize } from '../src/middleware/authorize.js';
import { createTenantResolver } from '../src/middleware/tenantResolver.js';

const currentPassword = 'Correct-Horse-Battery-1';
const schoolId = 'c5b7cd71-2e90-42f3-916d-400ae4d64cdf';

class FakeAuthRepository {
  constructor(passwordHash) {
    this.accounts = new Map();
    this.refreshTokens = new Map();
    this.resetTokens = new Map();
    this.school = {
      id: schoolId,
      name: 'North School',
      schoolCode: 'NORTH-01',
      schemaName: 'tenant_north_01_0123456789ab',
      isActive: true,
    };
    this.adminAssigned = true;

    const accounts = [
      { id: '00000000-0000-4000-8000-000000000001', email: 'super@example.test', role: 'super_admin', scope: { type: 'platform' } },
      { id: '00000000-0000-4000-8000-000000000002', email: 'admin@example.test', role: 'admin', scope: { type: 'platform' } },
      { id: '00000000-0000-4000-8000-000000000003', email: 'principal@example.test', role: 'principal', scope: { type: 'school', schoolId, schoolCode: 'NORTH-01' } },
      { id: '00000000-0000-4000-8000-000000000004', email: 'teacher@example.test', role: 'teacher', scope: { type: 'school', schoolId, schoolCode: 'NORTH-01' } },
      { id: '00000000-0000-4000-8000-000000000005', email: 'student@example.test', role: 'student', scope: { type: 'school', schoolId, schoolCode: 'NORTH-01' } },
    ];

    for (const account of accounts) {
      this.accounts.set(account.id, {
        ...account,
        fullName: account.role,
        passwordHash,
        isActive: true,
      });
    }
  }

  async findIdentityByEmail(email) {
    return [...this.accounts.values()].find((account) => (
      account.email === email
    )) ?? null;
  }

  async getAccountById(scope, userId) {
    const account = this.accounts.get(userId);
    if (!account) {
      return null;
    }
    if (
      scope.type === 'school'
      && account.scope.type === 'school'
      && scope.schoolId !== account.scope.schoolId
    ) {
      return null;
    }
    return account;
  }

  async updateLastLogin() {
    return true;
  }

  async listAdminSchools() {
    return [{ id: schoolId, name: this.school.name, schoolCode: this.school.schoolCode }];
  }

  async storeRefreshToken(scope, token) {
    this.refreshTokens.set(token.tokenHash, {
      ...token,
      scope,
      revoked: false,
    });
    return true;
  }

  async rotateRefreshToken(scope, rotation) {
    const previous = this.refreshTokens.get(rotation.previousTokenHash);
    if (!previous || previous.scope.type !== scope.type || previous.userId !== rotation.userId) {
      return false;
    }
    if (previous.revoked || previous.expiresAt <= new Date()) {
      for (const token of this.refreshTokens.values()) {
        if (token.familyId === previous.familyId) {
          token.revoked = true;
        }
      }
      return false;
    }

    previous.revoked = true;
    this.refreshTokens.set(rotation.tokenHash, {
      ...rotation,
      familyId: previous.familyId,
      scope,
      revoked: false,
    });
    return true;
  }

  async revokeRefreshToken(_scope, userId, tokenHash) {
    const token = this.refreshTokens.get(tokenHash);
    if (!token || token.userId !== userId) {
      return false;
    }
    token.revoked = true;
    return true;
  }

  async updatePasswordAndRevokeRefreshTokens(_scope, userId, passwordHash) {
    const account = this.accounts.get(userId);
    if (!account || !account.isActive) {
      return false;
    }
    account.passwordHash = passwordHash;
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId) {
        token.revoked = true;
      }
    }
    return true;
  }

  async getSchoolByCode(code) {
    return code.toLowerCase() === this.school.schoolCode.toLowerCase()
      ? this.school
      : null;
  }

  async createPasswordResetToken(scope, token) {
    this.resetTokens.set(token.tokenHash, { ...token, scope, used: false });
  }

  async deletePasswordResetToken(_scope, tokenHash) {
    this.resetTokens.delete(tokenHash);
  }

  async consumePasswordReset(reset) {
    const record = this.resetTokens.get(reset.tokenHash);
    if (!record || record.used || record.expiresAt <= new Date()) {
      return false;
    }
    const account = this.accounts.get(record.userId);
    if (!account?.isActive) {
      return false;
    }
    account.passwordHash = reset.passwordHash;
    record.used = true;
    for (const token of this.refreshTokens.values()) {
      if (token.userId === record.userId) {
        token.revoked = true;
      }
    }
    return true;
  }

  async getSchoolById(id) {
    return id === this.school.id ? this.school : null;
  }

  async isAdminAssignedToSchool() {
    return this.adminAssigned;
  }

  async getPoolForSchool() {
    return { query: async () => ({ rows: [{ '?column?': 1 }] }) };
  }
}

class FakeEmailService {
  constructor() {
    this.sent = [];
  }

  assertConfigured() {}

  async sendPasswordResetEmail(message) {
    this.sent.push(message);
  }
}

async function createFixture() {
  const passwordHash = await bcrypt.hash(currentPassword, 4);
  const repository = new FakeAuthRepository(passwordHash);
  const emailService = new FakeEmailService();
  const service = new AuthService({
    repository,
    emailService,
    authConfig: {
      accessSecret: 'a'.repeat(48),
      refreshSecret: 'b'.repeat(48),
      accessTtl: '15m',
      refreshTtl: '7d',
      passwordResetTtlMillis: 30 * 60 * 1000,
      bcryptRounds: 4,
      issuer: 'test-auth',
    },
  });
  return { service, repository, emailService };
}

function runMiddleware(middleware, request) {
  return new Promise((resolve) => {
    middleware(request, {}, (error) => resolve(error));
  });
}

test('issues protected access and refresh tokens for all five roles', async () => {
  const { service } = await createFixture();
  const logins = [
    () => service.login({ email: 'super@example.test', password: currentPassword }),
    () => service.login({ email: 'admin@example.test', password: currentPassword }),
    () => service.login({ email: 'principal@example.test', password: currentPassword }),
    () => service.login({ email: 'teacher@example.test', password: currentPassword }),
    () => service.login({ email: 'student@example.test', password: currentPassword }),
  ];

  for (const login of logins) {
    const session = await login();
    const identity = await service.authenticateAccessToken(session.accessToken);
    assert.equal(identity.role, session.user.role);
    assert.ok(session.refreshToken);
    assert.equal('passwordHash' in identity, false);
    assert.equal('passwordHash' in session.user, false);
  }
});

test('rejects invalid credentials, inactive accounts, and invalid tokens', async () => {
  const { service, repository } = await createFixture();
  await assert.rejects(
    service.login({ email: 'super@example.test', password: 'wrong-password' }),
    (error) => error instanceof AuthError && error.statusCode === 401,
  );

  const inactive = repository.accounts.get('00000000-0000-4000-8000-000000000001');
  inactive.isActive = false;
  await assert.rejects(
    service.login({ email: inactive.email, password: currentPassword }),
    (error) => error.code === 'INVALID_CREDENTIALS',
  );

  await assert.rejects(
    service.authenticateAccessToken('not-a-jwt'),
    (error) => error.code === 'INVALID_TOKEN',
  );
});

test('does not issue refresh tokens if an account is deactivated during login', async () => {
  const { service, repository } = await createFixture();
  repository.updateLastLogin = async () => false;

  await assert.rejects(
    service.login({ email: 'admin@example.test', password: currentPassword }),
    (error) => error.code === 'ACCOUNT_UNAVAILABLE',
  );
  assert.equal(repository.refreshTokens.size, 0);
});

test('rotates refresh tokens once and logout revokes the active token', async () => {
  const { service } = await createFixture();
  const session = await service.login({ email: 'super@example.test', password: currentPassword });
  const rotated = await service.refreshTokens(session.refreshToken, 'platform');

  await assert.rejects(
    service.refreshTokens(session.refreshToken, 'platform'),
    (error) => error.code === 'INVALID_TOKEN',
  );
  await assert.rejects(
    service.refreshTokens(rotated.refreshToken, 'platform'),
    (error) => error.code === 'INVALID_TOKEN',
  );

  const nextSession = await service.login({ email: 'admin@example.test', password: currentPassword });
  await service.logout(nextSession.refreshToken, 'platform');
  await assert.rejects(
    service.refreshTokens(nextSession.refreshToken, 'platform'),
    (error) => error.code === 'INVALID_TOKEN',
  );
});

test('password change and reset revoke refresh sessions and consume reset tokens once', async () => {
  const { service, repository, emailService } = await createFixture();
  const session = await service.login({ email: 'student@example.test', password: currentPassword });
  await service.changePassword(session.user, {
    currentPassword,
    newPassword: 'Another-Secure-Password-2',
  });
  await assert.rejects(
    service.refreshTokens(session.refreshToken, 'school'),
    (error) => error.code === 'INVALID_TOKEN',
  );
  await assert.rejects(
    service.login({ email: 'student@example.test', password: currentPassword }),
    (error) => error.code === 'INVALID_CREDENTIALS',
  );

  await service.initiatePasswordReset(
    { id: '00000000-0000-4000-8000-000000000001', role: 'super_admin', scope: 'platform' },
    '00000000-0000-4000-8000-000000000001',
  );
  assert.match(emailService.sent[0].token, /^[a-f0-9]{64}$/);
  await service.resetPassword({
    token: emailService.sent[0].token,
    newPassword: 'Reset-Secure-Password-3',
  });
  await assert.rejects(
    service.resetPassword({
      token: emailService.sent[0].token,
      newPassword: 'Reset-Secure-Password-4',
    }),
    (error) => error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(repository.resetTokens.values().next().value.used, true);
});

test('only assigned Admins and Super Admins can initiate managed account resets', async () => {
  const { service, repository, emailService } = await createFixture();
  const admin = repository.accounts.get('00000000-0000-4000-8000-000000000002');
  const principal = repository.accounts.get('00000000-0000-4000-8000-000000000003');
  const adminActor = { id: admin.id, role: admin.role, scope: 'platform' };

  repository.adminAssigned = false;
  await assert.rejects(
    service.initiatePasswordReset(adminActor, principal.id),
    (error) => error.code === 'FORBIDDEN' && error.statusCode === 403,
  );
  assert.equal(emailService.sent.length, 0);

  repository.adminAssigned = true;
  await service.initiatePasswordReset(adminActor, principal.id);
  assert.equal(emailService.sent.length, 1);
  assert.equal(emailService.sent[0].email, principal.email);

  const student = repository.accounts.get('00000000-0000-4000-8000-000000000005');
  await assert.rejects(
    service.initiatePasswordReset({ id: student.id, role: student.role, scope: 'school' }, principal.id),
    (error) => error.code === 'FORBIDDEN' && error.statusCode === 403,
  );
});

test('validates roles and prevents cross-school tenant resolution', async () => {
  const roles = ['super_admin', 'admin', 'principal', 'teacher', 'student'];
  for (const role of roles) {
    const error = await runMiddleware(authorize(role), { user: { role } });
    assert.equal(error, undefined);
  }

  const forbidden = await runMiddleware(authorize('admin'), { user: { role: 'student' } });
  assert.equal(forbidden.statusCode, 403);
  const unauthenticated = await runMiddleware(authorize('student'), {});
  assert.equal(unauthenticated.statusCode, 401);

  const repository = new FakeAuthRepository('unused');
  const resolver = createTenantResolver({ repository });
  const schoolUser = {
    id: '00000000-0000-4000-8000-000000000005',
    role: 'student',
    scope: 'school',
    school: { id: schoolId },
  };
  const allowed = await runMiddleware(resolver, {
    user: schoolUser,
    params: { schoolId },
  });
  assert.equal(allowed, undefined);

  const crossedSchool = await runMiddleware(resolver, {
    user: schoolUser,
    params: { schoolId: '4c787c31-3bb2-45e0-8c56-0c1cb60f5e89' },
  });
  assert.equal(crossedSchool.statusCode, 403);

  const superAdmin = await runMiddleware(resolver, {
    user: { id: 'platform', role: 'super_admin', scope: 'platform' },
    params: { schoolId },
  });
  assert.equal(superAdmin.statusCode, 403);

  repository.adminAssigned = false;
  const unassignedAdmin = await runMiddleware(resolver, {
    user: { id: 'admin', role: 'admin', scope: 'platform' },
    params: { schoolId },
  });
  assert.equal(unassignedAdmin.statusCode, 403);
});

test('validates login and password-change request shapes with Zod', () => {
  assert.equal(
    loginSchema.safeParse({ email: ' USER@example.test ', password: 'old-password' }).data.email,
    'user@example.test',
  );
  assert.equal(
    loginSchema.safeParse({
      schoolCode: 'NORTH-01',
      role: 'student',
      email: 'user@example.test',
      password: 'x',
    }).success,
    false,
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: 'old-password',
      newPassword: 'short',
    }).success,
    false,
  );
});
