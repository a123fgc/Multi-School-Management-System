import { createHash } from 'node:crypto';
import { createTenantMigrationPool, createTenantPool } from '../config/database.js';
import { env } from '../config/env.js';

const TENANT_SCHEMA_PATTERN = /^tenant_[a-z0-9_]{1,56}$/;

export function validateTenantSchemaName(schemaName) {
  if (typeof schemaName !== 'string' || !TENANT_SCHEMA_PATTERN.test(schemaName)) {
    throw new Error(
      'Invalid tenant schema name. Expected tenant_ followed by lowercase letters, digits, or underscores.',
    );
  }

  return schemaName;
}

export function tenantSchemaNameFromSchoolCode(schoolCode) {
  if (typeof schoolCode !== 'string') {
    throw new Error('School code must be a string.');
  }

  const normalizedCode = schoolCode.trim().toLowerCase();

  if (!/^[a-z0-9](?:[a-z0-9_-]{0,50}[a-z0-9])?$/.test(normalizedCode)) {
    throw new Error(
      'Invalid school code. Use 1-52 letters, digits, underscores, or hyphens, beginning and ending with a letter or digit.',
    );
  }

  const slug = normalizedCode.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const suffix = createHash('sha256').update(normalizedCode).digest('hex').slice(0, 12);
  return validateTenantSchemaName(`tenant_${slug}_${suffix}`);
}

export class TenantPoolManager {
  constructor({
    poolFactory = createTenantPool,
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

  getPool(schemaName) {
    validateTenantSchemaName(schemaName);
    return this.runExclusive(async () => {
      if (this.closed) {
        throw new Error('Tenant pool manager is closed.');
      }

      await this.evictExpiredPools();

      const existing = this.pools.get(schemaName);
      if (existing) {
        existing.lastUsedAt = Date.now();
        return existing.pool;
      }

      if (this.pools.size >= this.maxPools) {
        await this.evictLeastRecentlyUsedPool();
      }

      const pool = this.poolFactory(schemaName);
      pool.on?.('error', (error) => {
        console.error(`Unexpected PostgreSQL pool error for tenant schema ${schemaName}:`, error);
      });
      this.pools.set(schemaName, { pool, lastUsedAt: Date.now() });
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

    for (const [schemaName] of expired) {
      await this.evictPool(schemaName);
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

  async evictPool(schemaName) {
    const entry = this.pools.get(schemaName);
    if (!entry) {
      return false;
    }

    this.pools.delete(schemaName);
    await entry.pool.end();
    return true;
  }

  createMigrationPool(schemaName) {
    validateTenantSchemaName(schemaName);
    return createTenantMigrationPool(schemaName);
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
