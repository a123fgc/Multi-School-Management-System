import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../src/config/env.js';
import { platformPool } from '../src/database/platformPool.js';

function pgDumpEnvironment(databaseName) {
  const childEnvironment = { ...process.env };
  delete childEnvironment.DATABASE_URL;

  if (env.migrationDatabaseUrl ?? env.databaseUrl) {
    const connection = new URL(env.migrationDatabaseUrl ?? env.databaseUrl);
    childEnvironment.PGHOST = decodeURIComponent(connection.hostname);
    childEnvironment.PGPORT = connection.port || '5432';
    childEnvironment.PGUSER = decodeURIComponent(connection.username);
    childEnvironment.PGPASSWORD = decodeURIComponent(connection.password);
    childEnvironment.PGSSLMODE = connection.searchParams.get('sslmode')
      ?? (env.database.ssl ? 'verify-full' : 'disable');
  } else {
    childEnvironment.PGHOST = env.database.host;
    childEnvironment.PGPORT = String(env.database.port);
    childEnvironment.PGUSER = env.database.user;
    childEnvironment.PGPASSWORD = env.database.password;
    childEnvironment.PGSSLMODE = env.database.ssl ? 'verify-full' : 'disable';
  }
  childEnvironment.PGDATABASE = databaseName;
  return childEnvironment;
}

function runPgDump(databaseName, destination) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.env.PG_DUMP_BIN || 'pg_dump',
      [
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        '--file',
        destination,
        '--dbname',
        databaseName,
      ],
      {
        env: pgDumpEnvironment(databaseName),
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => reject(new Error(`Could not start pg_dump: ${error.message}`)));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`pg_dump failed for ${databaseName} (exit ${code}): ${stderr.trim()}`));
    });
  });
}

async function sha256File(filename) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

async function backupDatabases() {
  const schoolResult = await platformPool.query(
    'SELECT schema_name FROM schools ORDER BY schema_name',
  );
  const database = env.database.database;
  const backupRoot = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
  const runDirectory = path.join(backupRoot, timestampForPath());
  await mkdir(backupRoot, { recursive: true });
  await mkdir(runDirectory, { recursive: false });

  const manifest = {
    createdAt: new Date().toISOString(),
    format: 'PostgreSQL custom archive (pg_dump --format=custom)',
    databases: [],
    tenantSchemas: schoolResult.rows.map((row) => row.schema_name),
  };

  {
    const filename = path.join(runDirectory, `${database}.dump`);
    try {
      await runPgDump(database, filename);
    } catch (error) {
      await rm(filename, { force: true });
      throw error;
    }
    manifest.databases.push({
      database,
      file: path.basename(filename),
      sha256: await sha256File(filename),
    });
    console.log(`Backed up ${database} including ${schoolResult.rowCount} tenant schema(s)`);
  }

  const manifestPath = path.join(runDirectory, 'manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(`Backup manifest: ${manifestPath}`);
}

try {
  await backupDatabases();
} catch (error) {
  console.error('Database backup failed:', error.message);
  process.exitCode = 1;
} finally {
  await platformPool.end();
}
