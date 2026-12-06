import 'dotenv/config';

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const pgPort = Number.parseInt(process.env.PGPORT ?? '5432', 10);

if (!Number.isInteger(pgPort) || pgPort < 1 || pgPort > 65535) {
  throw new Error('PGPORT must be an integer between 1 and 65535.');
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || undefined,
  database: {
    host: process.env.PGHOST ?? '127.0.0.1',
    port: pgPort,
    database: process.env.PGDATABASE ?? 'sms_platform',
    user: process.env.PGUSER ?? 'postgres',
    password: process.env.PGPASSWORD ?? '',
    ssl: process.env.PGSSL === 'true',
  },
};
