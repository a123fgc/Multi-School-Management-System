import 'dotenv/config';

function readPort(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? String(fallback), 10);

  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`);
  }

  return value;
}

function readPositiveInteger(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? String(fallback), 10);

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return value;
}

const port = readPort('PORT', 5000);
const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const pgPort = readPort('PGPORT', 5432);
const smtpPort = process.env.SMTP_PORT
  ? readPort('SMTP_PORT', 587)
  : 587;
const resetTokenTtlMinutes = readPositiveInteger('PASSWORD_RESET_TTL_MINUTES', 30);
const bcryptRounds = readPositiveInteger('BCRYPT_ROUNDS', 12);
const runtimeDatabaseRole = process.env.RUNTIME_DATABASE_ROLE ?? '';

if (bcryptRounds < 10 || bcryptRounds > 14) {
  throw new Error('BCRYPT_ROUNDS must be between 10 and 14.');
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  host,
  port,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || undefined,
  migrationDatabaseUrl: process.env.MIGRATION_DATABASE_URL || undefined,
  runtimeDatabaseRole,
  database: {
    host: process.env.PGHOST ?? '127.0.0.1',
    port: pgPort,
    database: process.env.PGDATABASE ?? 'sms_platform',
    adminDatabase: process.env.PGADMIN_DATABASE ?? 'postgres',
    user: process.env.PGUSER ?? 'postgres',
    password: process.env.PGPASSWORD ?? '',
    ssl: process.env.PGSSL === 'true',
    max: readPositiveInteger('PGPOOL_MAX', 10),
    idleTimeoutMillis: readPositiveInteger('PGIDLE_TIMEOUT_MS', 30000),
    connectionTimeoutMillis: readPositiveInteger('PGCONNECTION_TIMEOUT_MS', 5000),
    tenantPoolMax: readPositiveInteger('TENANT_POOL_MAX', 20),
    tenantPoolIdleTimeoutMillis: readPositiveInteger('TENANT_POOL_IDLE_TIMEOUT_MS', 900000),
  },
  auth: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
    passwordResetTtlMillis: resetTokenTtlMinutes * 60 * 1000,
    bcryptRounds,
    issuer: 'multi-school-management-system',
  },
  email: {
    appUrl: process.env.APP_URL ?? 'http://localhost:5173',
    smtpHost: process.env.SMTP_HOST ?? '',
    smtpPort,
    smtpUser: process.env.SMTP_USER ?? '',
    smtpPassword: process.env.SMTP_PASSWORD ?? '',
    from: process.env.SMTP_FROM ?? '',
  },
};

if (env.nodeEnv === 'production') {
  const { accessSecret, refreshSecret } = env.auth;
  if (
    Buffer.byteLength(accessSecret, 'utf8') < 32
    || Buffer.byteLength(refreshSecret, 'utf8') < 32
    || accessSecret === refreshSecret
  ) {
    throw new Error(
      'Production requires distinct JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values of at least 32 UTF-8 bytes.',
    );
  }
  if (!process.env.CLIENT_ORIGIN?.split(',').some((origin) => origin.trim())) {
    throw new Error('Production requires an explicit CLIENT_ORIGIN allowlist.');
  }
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(runtimeDatabaseRole)) {
    throw new Error('Production requires a valid RUNTIME_DATABASE_ROLE with no RLS bypass privileges.');
  }
  if (!env.migrationDatabaseUrl) {
    throw new Error('Production requires MIGRATION_DATABASE_URL for privileged schema migrations.');
  }
  if (env.databaseUrl) {
    const applicationUser = decodeURIComponent(new URL(env.databaseUrl).username);
    const migrationUser = decodeURIComponent(new URL(env.migrationDatabaseUrl).username);
    if (applicationUser === migrationUser || applicationUser !== runtimeDatabaseRole) {
      throw new Error('DATABASE_URL must use RUNTIME_DATABASE_ROLE, distinct from MIGRATION_DATABASE_URL.');
    }
  }
}
