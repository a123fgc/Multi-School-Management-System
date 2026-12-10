import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AuthError } from '../../utils/authError.js';
import { authRepository } from './auth.repository.js';
import { passwordResetEmailService } from '../../services/passwordResetEmail.service.js';

const TOKEN_SCOPES = new Set(['platform', 'school']);
const PLATFORM_ROLES = new Set(['super_admin', 'admin']);
const SCHOOL_ROLES = new Set(['principal', 'teacher', 'student']);
const dummyPasswordHash = bcrypt.hash(
  randomBytes(32).toString('hex'),
  env.auth.bcryptRounds,
);

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function durationInMilliseconds(duration) {
  const match = /^([1-9]\d*)(ms|s|m|h|d)$/.exec(duration);
  if (!match) {
    throw new AuthError('JWT expiration settings are invalid.', 500, 'AUTH_CONFIGURATION_ERROR');
  }

  const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return Number(match[1]) * units[match[2]];
}

function isValidPassword(password) {
  return typeof password === 'string'
    && password.length >= 12
    && Buffer.byteLength(password, 'utf8') <= 72;
}

function expectedAudience(scope) {
  return scope === 'platform' ? 'sms-platform' : 'sms-school';
}

function scopeFromClaims(claims) {
  if (claims.scope === 'platform') {
    return { type: 'platform' };
  }
  if (claims.scope === 'school' && typeof claims.schoolId === 'string') {
    return { type: 'school', schoolId: claims.schoolId };
  }
  throw new AuthError('Invalid authentication token.', 401, 'INVALID_TOKEN');
}

function validRoleForScope(role, scope) {
  return scope === 'platform'
    ? PLATFORM_ROLES.has(role)
    : SCHOOL_ROLES.has(role);
}

function publicUser(account, schools = []) {
  const user = {
    id: account.id,
    email: account.email,
    fullName: account.fullName,
    role: account.role,
    scope: account.scope.type,
  };

  if (account.scope.type === 'school') {
    user.school = {
      id: account.scope.schoolId,
      code: account.scope.schoolCode,
    };
  }
  if (account.role === 'admin') {
    user.schools = schools.map(({ id, name, schoolCode }) => ({ id, name, schoolCode }));
  }
  return user;
}

export class AuthService {
  constructor({
    repository = authRepository,
    emailService = passwordResetEmailService,
    authConfig = env.auth,
  } = {}) {
    this.repository = repository;
    this.emailService = emailService;
    this.authConfig = authConfig;
  }

  assertJwtConfiguration() {
    if (
      typeof this.authConfig.accessSecret !== 'string'
      || Buffer.byteLength(this.authConfig.accessSecret, 'utf8') < 32
      || typeof this.authConfig.refreshSecret !== 'string'
      || Buffer.byteLength(this.authConfig.refreshSecret, 'utf8') < 32
      || this.authConfig.accessSecret === this.authConfig.refreshSecret
    ) {
      throw new AuthError(
        'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different secrets with at least 32 characters each.',
        503,
        'AUTH_NOT_CONFIGURED',
      );
    }

    durationInMilliseconds(this.authConfig.accessTtl);
    durationInMilliseconds(this.authConfig.refreshTtl);
  }

  createTokenPair(account) {
    this.assertJwtConfiguration();
    const scope = account.scope.type;
    if (!TOKEN_SCOPES.has(scope) || !validRoleForScope(account.role, scope)) {
      throw new AuthError('Account role is not valid for this login type.', 403, 'ROLE_SCOPE_MISMATCH');
    }

    const baseClaims = {
      sub: account.id,
      role: account.role,
      scope,
    };
    if (scope === 'school') {
      baseClaims.schoolId = account.scope.schoolId;
    }

    const accessToken = jwt.sign(
      { ...baseClaims, tokenType: 'access' },
      this.authConfig.accessSecret,
      {
        expiresIn: this.authConfig.accessTtl,
        issuer: this.authConfig.issuer,
        audience: expectedAudience(scope),
      },
    );
    const familyId = randomUUID();
    const refreshToken = jwt.sign(
      { ...baseClaims, tokenType: 'refresh', jti: randomUUID(), familyId },
      this.authConfig.refreshSecret,
      {
        expiresIn: this.authConfig.refreshTtl,
        issuer: this.authConfig.issuer,
        audience: expectedAudience(scope),
      },
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.authConfig.accessTtl,
      refresh: {
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt: new Date(Date.now() + durationInMilliseconds(this.authConfig.refreshTtl)),
      },
    };
  }

  verifyToken(token, tokenType, { ignoreExpiration = false } = {}) {
    this.assertJwtConfiguration();
    if (typeof token !== 'string' || token.length > 4096) {
      throw new AuthError('Invalid authentication token.', 401, 'INVALID_TOKEN');
    }

    const decoded = jwt.decode(token);
    if (
      !decoded
      || typeof decoded !== 'object'
      || !TOKEN_SCOPES.has(decoded.scope)
    ) {
      throw new AuthError('Invalid authentication token.', 401, 'INVALID_TOKEN');
    }

    let claims;
    try {
      claims = jwt.verify(
        token,
        tokenType === 'access' ? this.authConfig.accessSecret : this.authConfig.refreshSecret,
        {
          issuer: this.authConfig.issuer,
          audience: expectedAudience(decoded.scope),
          ignoreExpiration,
        },
      );
    } catch {
      throw new AuthError('Invalid or expired authentication token.', 401, 'INVALID_TOKEN');
    }

    if (
      claims.tokenType !== tokenType
      || typeof claims.sub !== 'string'
      || !validRoleForScope(claims.role, claims.scope)
    ) {
      throw new AuthError('Invalid authentication token.', 401, 'INVALID_TOKEN');
    }

    if (claims.scope === 'school' && typeof claims.schoolId !== 'string') {
      throw new AuthError('Invalid authentication token.', 401, 'INVALID_TOKEN');
    }

    return claims;
  }

  async login({ email, password }) {
    const account = await this.repository.findIdentityByEmail(email);
    return this.authenticateCredentials(account, password);
  }

  async authenticateCredentials(account, password) {
    const passwordHash = account?.passwordHash ?? await dummyPasswordHash;
    const validPassword = await bcrypt.compare(password, passwordHash);
    if (!account || !account.isActive || !validPassword) {
      throw new AuthError('Invalid email, password, or account status.', 401, 'INVALID_CREDENTIALS');
    }

    const tokenPair = this.createTokenPair(account);
    const loginUpdated = await this.repository.updateLastLogin(account.scope, account.id);
    const tokenStored = loginUpdated && await this.repository.storeRefreshToken(account.scope, {
      userId: account.id,
      ...tokenPair.refresh,
    });
    if (!tokenStored) {
      throw new AuthError('Account is unavailable.', 401, 'ACCOUNT_UNAVAILABLE');
    }

    const schools = account.role === 'admin'
      ? await this.repository.listAdminSchools(account.id)
      : [];
    return {
      accessToken: tokenPair.accessToken,
      refreshToken: tokenPair.refreshToken,
      tokenType: 'Bearer',
      expiresIn: tokenPair.expiresIn,
      user: publicUser(account, schools),
    };
  }

  async authenticateAccessToken(token) {
    const claims = this.verifyToken(token, 'access');
    const scope = scopeFromClaims(claims);
    const account = await this.repository.getAccountById(scope, claims.sub);
    if (
      !account
      || !account.isActive
      || account.role !== claims.role
      || account.scope.type !== scope.type
      || (scope.type === 'school' && account.scope.schoolId !== scope.schoolId)
    ) {
      throw new AuthError('Account is unavailable.', 401, 'ACCOUNT_UNAVAILABLE');
    }
    return publicUser(account);
  }

  async refreshTokens(refreshToken) {
    const claims = this.verifyToken(refreshToken, 'refresh');
    const scope = scopeFromClaims(claims);
    const account = await this.repository.getAccountById(scope, claims.sub);
    if (
      !account
      || !account.isActive
      || account.role !== claims.role
      || account.scope.type !== scope.type
      || (scope.type === 'school' && account.scope.schoolId !== scope.schoolId)
    ) {
      throw new AuthError('Account is unavailable.', 401, 'ACCOUNT_UNAVAILABLE');
    }

    const tokenPair = this.createTokenPair(account);
    const rotated = await this.repository.rotateRefreshToken(scope, {
      userId: account.id,
      previousTokenHash: hashToken(refreshToken),
      ...tokenPair.refresh,
    });
    if (!rotated) {
      throw new AuthError('Refresh token has already been used or revoked.', 401, 'INVALID_TOKEN');
    }

    return {
      accessToken: tokenPair.accessToken,
      refreshToken: tokenPair.refreshToken,
      tokenType: 'Bearer',
      expiresIn: tokenPair.expiresIn,
      user: publicUser(account),
    };
  }

  async logout(refreshToken) {
    const claims = this.verifyToken(refreshToken, 'refresh', { ignoreExpiration: true });
    const scope = scopeFromClaims(claims);
    await this.repository.revokeRefreshToken(scope, claims.sub, hashToken(refreshToken));
  }

  async changePassword(user, { currentPassword, newPassword }) {
    if (!isValidPassword(newPassword)) {
      throw new AuthError(
        'New password must contain at least 12 characters and no more than 72 UTF-8 bytes.',
        400,
        'INVALID_PASSWORD',
      );
    }

    const scope = user.scope === 'platform'
      ? { type: 'platform' }
      : { type: 'school', schoolId: user.school.id };
    const account = await this.repository.getAccountById(scope, user.id);
    if (!account || !account.isActive) {
      throw new AuthError('Account is unavailable.', 401, 'ACCOUNT_UNAVAILABLE');
    }
    if (!await bcrypt.compare(currentPassword, account.passwordHash)) {
      throw new AuthError('Current password is incorrect.', 400, 'CURRENT_PASSWORD_INVALID');
    }
    if (await bcrypt.compare(newPassword, account.passwordHash)) {
      throw new AuthError('New password must differ from the current password.', 400, 'PASSWORD_UNCHANGED');
    }

    const passwordHash = await bcrypt.hash(newPassword, this.authConfig.bcryptRounds);
    const updated = await this.repository.updatePasswordAndRevokeRefreshTokens(
      scope,
      account.id,
      passwordHash,
    );
    if (!updated) {
      throw new AuthError('Account is unavailable.', 401, 'ACCOUNT_UNAVAILABLE');
    }
  }

  async initiatePasswordReset(actor, userId) {
    if (!['super_admin', 'admin'].includes(actor.role)) {
      throw new AuthError('Only Admin and Super Admin can initiate password resets.', 403, 'FORBIDDEN');
    }

    const target = await this.repository.getAccountById(
      { type: 'platform' },
      userId,
    );
    if (!target || !target.isActive) {
      throw new AuthError('Active account was not found.', 404, 'RESOURCE_NOT_FOUND');
    }
    if (actor.role === 'admin') {
      const schoolId = target.scope.type === 'school' ? target.scope.schoolId : null;
      if (
        !schoolId
        || actor.scope !== 'platform'
        || !await this.repository.isAdminAssignedToSchool(actor.id, schoolId)
      ) {
        throw new AuthError('This admin cannot reset the selected account.', 403, 'FORBIDDEN');
      }
    }

    this.emailService.assertConfigured();
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    await this.repository.createPasswordResetToken(target.scope, {
      userId: target.id,
      tokenHash,
      expiresAt: new Date(Date.now() + this.authConfig.passwordResetTtlMillis),
    });

    try {
      await this.emailService.sendPasswordResetEmail({
        email: target.email,
        fullName: target.fullName,
        token,
        scope: target.scope.type,
        schoolCode: target.scope.type === 'school' ? target.scope.schoolCode : undefined,
      });
    } catch (error) {
      try {
        await this.repository.deletePasswordResetToken(target.scope, tokenHash);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Password reset email delivery and reset-token cleanup both failed.',
        );
      }
      console.error('Password reset email delivery failed:', error.message);
      throw new AuthError(
        'Password reset email could not be sent. Please try again later.',
        503,
        'EMAIL_DELIVERY_FAILED',
      );
    }

    return { message: 'A password reset link was sent to the account email.' };
  }

  async resetPassword({ token, newPassword }) {
    if (!isValidPassword(newPassword)) {
      throw new AuthError(
        'New password must contain at least 12 characters and no more than 72 UTF-8 bytes.',
        400,
        'INVALID_PASSWORD',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, this.authConfig.bcryptRounds);
    const consumed = await this.repository.consumePasswordReset({
      tokenHash: hashToken(token),
      passwordHash,
    });
    if (!consumed) {
      throw new AuthError('Password reset token is invalid or expired.', 400, 'INVALID_RESET_TOKEN');
    }
  }
}

export const authService = new AuthService();
