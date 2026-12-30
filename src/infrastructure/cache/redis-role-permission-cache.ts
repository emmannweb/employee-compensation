import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { isPermissionCode } from '@domain/service/authorization.service';
import { CacheReadResult, RolePermissionCachePort } from '@application/ports/role-permission-cache.port';
import { REDIS_CLIENT } from './redis.tokens';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class RedisRolePermissionCache implements RolePermissionCachePort, OnModuleDestroy {
  private readonly logger = new Logger(RedisRolePermissionCache.name);
  private readonly ttlSeconds: number;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    config: ConfigService,
  ) {
    this.ttlSeconds = config.getOrThrow<number>('AUTHZ_PERMISSION_CACHE_TTL_SECONDS');
  }

  async get(roleId: string, version: string): Promise<CacheReadResult> {
    try {
      const cached = await this.redis.get(this.key(roleId, version));
      if (cached === null) {
        return { status: 'miss' };
      }

      const permissions: unknown = JSON.parse(cached);
      if (!Array.isArray(permissions) || !permissions.every(isPermissionCode)) {
        this.logger.warn(`Discarding malformed role permission cache entry for role ${roleId}.`);
        await this.redis.del(this.key(roleId, version));
        return { status: 'miss' };
      }
      return { status: 'hit', permissions };
    } catch (error: unknown) {
      this.logger.warn(`Role permission cache read failed; PostgreSQL fallback will be used: ${this.errorSummary(error)}`);
      return { status: 'unavailable' };
    }
  }

  async set(roleId: string, version: string, permissions: readonly string[]): Promise<boolean> {
    try {
      const result = await this.redis.set(this.key(roleId, version), JSON.stringify(permissions), 'EX', this.ttlSeconds);
      return result === 'OK';
    } catch (error: unknown) {
      this.logger.warn(`Role permission cache write failed: ${this.errorSummary(error)}`);
      return false;
    }
  }

  async delete(roleId: string, version: string): Promise<boolean> {
    try {
      await this.redis.del(this.key(roleId, version));
      return true;
    } catch (error: unknown) {
      this.logger.warn(`Role permission cache invalidation failed: ${this.errorSummary(error)}`);
      return false;
    }
  }

  async close(): Promise<void> {
    if (this.redis.status === 'ready') {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }

  private key(roleId: string, version: string): string {
    return `authz:role:${roleId}:permissions:v${version}`;
  }

  private errorSummary(error: unknown): string {
    return error instanceof Error ? `${error.name}: ${error.message}` : 'Non-Error cache failure';
  }
}
