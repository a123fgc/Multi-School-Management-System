import { createDatabasePool } from '../config/database.js';
import { env } from '../config/env.js';

const TENANT_DATABASE_PATTERN = /^sms_school_[a-z0-9](?:[a-z0-9_-]{0,50}[a-z0-9])?$/;

export function validateTenantDatabaseName(databaseName) {
  if (typeof databaseName !== 'string' || !TENANT_DATABASE_PATTERN.test(databaseName)) {
    throw new Error(
      'Invalid tenant database name. Expected sms_school_ followed by a lowercase school identifier using letters, digits, underscores, or hyphens.',
    );
  }

  return databaseName;
}

export function tenantDatabaseNameFromSchoolCode(schoolCode) {
  if (typeof schoolCode !== 'string') {
    throw new Error('School code must be a string.');
  }

  const normalizedCode = schoolCode.trim().toLowerCase();

  if (!/^[a-z0-9](?:[a-z0-9_-]{0,50}[a-z0-9])?$/.test(normalizedCode)) {
    throw new Error(
      'Invalid school code. Use 1-52 letters, digits, underscores, or hyphens, beginning and ending with a letter or digit.',
    );
  }

  return validateTenantDatabaseName(`sms_school_${normalizedCode}`);
}

export class TenantPoolManager {
  constructor({
    poolFactory = createDatabasePool,
    maxPools = env.database.tenantPoolMax,
    idleTimeoutMillis = env.database.tenantPoolIdleTimeoutMillis,
    sweepIntervalMillis = Math.min(idleTimeoutMillis, 60000),
  } = {}) {
    if (!Number.isInteger(maxPools) || maxPools < 1) {
      throw new Error('maxPools must be a positive integer.');
    }
    if (!Number.isInteger(idleTimeoutMillis) || idleTimeoutMillis < 1) {
      throw new Error('idleTimeoutMillis must be a positive integer.');
    }
    if (!Number.isInteger(sweepIntervalMillis) || sweepIntervalMillis < 1) {
      throw new Error('sweepIntervalMillis must be a positive integer.');
    }

    this.poolFactory = poolFactory;
    this.maxPools = maxPools;
    this.idleTimeoutMillis = idleTimeoutMillis;
    this.pools = new Map();
    this.acquisitionQueue = Promise.resolve();
    this.closed = false;
    this.sweepTimer = setInterval(() => {
      this.evictExpiredPools().catch((error) => {
        console.error('Tenant pool idle eviction failed:', error);
      });
    }, sweepIntervalMillis);
    this.sweepTimer.unref();
  }

  getPool(databaseName) {
    validateTenantDatabaseName(databaseName);
    return this.runExclusive(async () => {
      if (this.closed) {
        throw new Error('Tenant pool manager is closed.');
      }

      await this.evictExpiredPools();

      const existing = this.pools.get(databaseName);
      if (existing) {
        existing.lastUsedAt = Date.now();
        return existing.pool;
      }

      if (this.pools.size >= this.maxPools) {
        await this.evictLeastRecentlyUsedPool();
      }

      const pool = this.poolFactory(databaseName);
      pool.on?.('error', (error) => {
        console.error(`Unexpected PostgreSQL pool error for ${databaseName}:`, error);
      });
      this.pools.set(databaseName, { pool, lastUsedAt: Date.now() });
      return pool;
    });
  }

  async runExclusive(operation) {
    const previousOperation = this.acquisitionQueue;
    let release;
    this.acquisitionQueue = new Promise((resolve) => {
      release = resolve;
    });

    await previousOperation;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  async evictExpiredPools(now = Date.now()) {
    const expired = [...this.pools.entries()]
      .filter(([, entry]) => (
        now - entry.lastUsedAt >= this.idleTimeoutMillis
        && entry.pool.waitingCount === 0
        && entry.pool.totalCount === entry.pool.idleCount
      ))
      .sort(([, first], [, second]) => first.lastUsedAt - second.lastUsedAt);

    for (const [databaseName] of expired) {
      await this.evictPool(databaseName);
    }
  }

  async evictLeastRecentlyUsedPool() {
    const idleEntries = [...this.pools.entries()]
      .filter(([, { pool }]) => (
        pool.waitingCount === 0
        && pool.totalCount === pool.idleCount
      ))
      .sort(([, first], [, second]) => first.lastUsedAt - second.lastUsedAt);

    if (idleEntries.length === 0) {
      throw new Error(
        `Tenant pool capacity (${this.maxPools}) reached and no idle pool can be safely evicted.`,
      );
    }

    await this.evictPool(idleEntries[0][0]);
  }

  async evictPool(databaseName) {
    const entry = this.pools.get(databaseName);
    if (!entry) {
      return false;
    }

    this.pools.delete(databaseName);
    await entry.pool.end();
    return true;
  }

  close() {
    clearInterval(this.sweepTimer);
    return this.runExclusive(async () => {
      this.closed = true;
      const entries = [...this.pools.entries()];
      this.pools.clear();
      const results = await Promise.allSettled(entries.map(([, entry]) => entry.pool.end()));
      const errors = results
        .filter((result) => result.status === 'rejected')
        .map((result) => result.reason);

      if (errors.length > 0) {
        throw new AggregateError(errors, 'One or more tenant pools failed to close.');
      }
    });
  }
}

export const tenantPoolManager = new TenantPoolManager();
