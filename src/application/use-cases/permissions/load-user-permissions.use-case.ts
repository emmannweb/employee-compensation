import { Inject, Injectable } from '@nestjs/common';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { ROLE_PERMISSION_CACHE } from '@application/ports/application.tokens';
import { AccessControlRepository } from '@domain/repositories/access-control-repository';
import { RolePermissionCachePort } from '@application/ports/role-permission-cache.port';
import { PermissionCode } from '@domain/service/authorization.service';

const MAX_SNAPSHOT_RETRIES = 3;

@Injectable()
export class LoadUserPermissionsUseCase {
  constructor(
    @Inject(ACCESS_CONTROL_REPOSITORY) private readonly repository: AccessControlRepository,
    @Inject(ROLE_PERMISSION_CACHE) private readonly cache: RolePermissionCachePort,
  ) {}

  async execute(userId: string): Promise<PermissionCode[]> {
    for (let attempt = 0; attempt < MAX_SNAPSHOT_RETRIES; attempt += 1) {
      const state = await this.repository.getAuthorizationState(userId);
      if (!state || state.status !== 'active' || !state.roleId || !state.roleIsActive || !state.permissionsVersion) {
        return [];
      }

      const cached = await this.cache.get(state.roleId, state.permissionsVersion);
      if (cached.status === 'hit') {
        return cached.permissions ?? [];
      }

      const snapshot = await this.repository.getRolePermissions(state.roleId, state.permissionsVersion);
      if (!snapshot) {
        continue;
      }

      await this.cache.set(state.roleId, snapshot.permissionsVersion, snapshot.permissions);
      return snapshot.permissions;
    }

    throw new Error('Authorization state changed repeatedly while permissions were being loaded.');
  }
}
