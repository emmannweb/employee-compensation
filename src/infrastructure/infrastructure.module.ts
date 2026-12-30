import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { PostgresEmployeeRepository } from './persistence/postgres-employee.repository';
import { OutboxProcessor } from './messaging/outbox.processor';
import { EmailService } from './messaging/email.service';
import { EventHandlerService } from './messaging/event-handler.service';
import { EMPLOYEE_REPOSITORY } from '@domain/tokens/employee.repository.token';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { ROLE_PERMISSION_CACHE, ROLE_PERMISSION_CACHE_REFRESHER, TOKEN_VERIFIER } from '@application/ports/application.tokens';
import { PostgresAccessControlRepository } from './persistence/postgres-access-control.repository';
import { JoseTokenVerifier } from './authentication/jose-token-verifier';
import { RedisRolePermissionCache } from './cache/redis-role-permission-cache';
import { RedisRolePermissionCacheRefresher } from './cache/redis-role-permission-cache-refresher';
import { Redis } from 'ioredis';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { REDIS_CLIENT } from './cache/redis.tokens';

@Module({
  imports: [DatabaseModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const redis = new Redis(config.getOrThrow<string>('REDIS_URL'), {
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          connectTimeout: 1_000,
          commandTimeout: 2_000,
          retryStrategy: attempt => Math.min(attempt * 100, 2_000),
        });
        const logger = new Logger('RedisClient');
        redis.on('error', error => logger.warn(`Redis connection error: ${error.message}`));
        return redis;
      },
    },
    {
      provide: EMPLOYEE_REPOSITORY,
      useClass: PostgresEmployeeRepository,
    },
    {
      provide: ACCESS_CONTROL_REPOSITORY,
      useClass: PostgresAccessControlRepository,
    },
    {
      provide: TOKEN_VERIFIER,
      useClass: JoseTokenVerifier,
    },
    {
      provide: ROLE_PERMISSION_CACHE,
      useClass: RedisRolePermissionCache,
    },
    {
      provide: ROLE_PERMISSION_CACHE_REFRESHER,
      useClass: RedisRolePermissionCacheRefresher,
    },
    OutboxProcessor,
    EmailService,
    EventHandlerService,
  ],
  exports: [EMPLOYEE_REPOSITORY, ACCESS_CONTROL_REPOSITORY, TOKEN_VERIFIER, ROLE_PERMISSION_CACHE, ROLE_PERMISSION_CACHE_REFRESHER],
})
export class InfrastructureModule {}
