import app from './app.js';
import { env } from './config/env.js';
import { adminPool, migrationPool, platformPool } from './database/platformPool.js';
import { tenantPoolManager } from './database/tenantPoolManager.js';

const server = app.listen(env.port, env.host, () => {
  console.log(`School Management API listening on ${env.host}:${env.port}`);
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  console.log(`${signal} received. Shutting down gracefully.`);
  server.close(async (serverError) => {
    if (serverError) {
      console.error('HTTP server shutdown failed:', serverError);
      process.exitCode = 1;
    }

    const results = await Promise.allSettled([
      tenantPoolManager.close(),
      platformPool.end(),
      migrationPool.end(),
      adminPool.end(),
    ]);
    const errors = results
      .filter((result) => result.status === 'rejected')
      .map((result) => result.reason);

    for (const error of errors) {
      console.error('Database pool shutdown failed:', error);
    }

    if (errors.length > 0) {
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
