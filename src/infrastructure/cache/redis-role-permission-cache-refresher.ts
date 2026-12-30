import { Inject, Injectable } from '@nestjs/common';
import { AccessControlRepository } from '@domain/repositories/access-control-repository';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { ROLE_PERMISSION_CACHE } from '@application/ports/application.tokens';
import { RolePermissionCachePort } from '@application/ports/role-permission-cache.port';
import { RolePermissionCacheRefresherPort } from '@application/ports/role-permission-cache-refresher.port';

@Injectable()
export class RedisRolePermissionCacheRefresher implements RolePermissionCacheRefresherPort {
  constructor(
    @Inject(ACCESS_CONTROL_REPOSITORY) private readonly repository: AccessControlRepository,
    @Inject(ROLE_PERMISSION_CACHE) private readonly cache: RolePermissionCachePort,
  ) {}

  async refreshRole(roleId: string, expectedVersion: string, staleVersion: string | null): Promise<void> {
    if (staleVersion && !(await this.cache.delete(roleId, staleVersion))) {
      throw new Error('Redis did not acknowledge invalidation of the previous cache version.');
    }

    const snapshot = await this.repository.getCurrentRolePermissions(roleId);
    if (snapshot.permissionsVersion !== expectedVersion) {
      throw new Error('The role permissions changed again while its cache was being refreshed.');
    }
    if (!(await this.cache.set(roleId, snapshot.permissionsVersion, snapshot.permissions))) {
      throw new Error('Redis did not acknowledge the role-permission cache refresh.');
    }
  }

  async refreshLatestRole(roleId: string, staleVersion: string | null): Promise<void> {
    if (staleVersion && !(await this.cache.delete(roleId, staleVersion))) {
      throw new Error('Redis did not acknowledge invalidation of the previous cache version.');
    }
    const snapshot = await this.repository.getCurrentRolePermissions(roleId);
    if (!(await this.cache.set(roleId, snapshot.permissionsVersion, snapshot.permissions))) {
      throw new Error('Redis did not acknowledge the role-permission cache refresh.');
    }
  }
}
