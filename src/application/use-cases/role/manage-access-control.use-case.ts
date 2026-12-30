import { Inject, Injectable } from '@nestjs/common';
import { AccessControlRepository, RoleSummary } from '@domain/repositories/access-control-repository';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { ROLE_PERMISSION_CACHE_REFRESHER } from '@application/ports/application.tokens';
import { RolePermissionCacheRefresherPort } from '@application/ports/role-permission-cache-refresher.port';
import { isPermissionCode } from '@domain/service/authorization.service';
import { AccessControlConflictError, RolePermissionCacheRefreshError } from '@domain/errors/authentication.errors';
import { RoleSummaryDto } from '@application/dtos/role/role-summary.dto';
import { RoleSummaryDtoMapper } from '@application/mappers/role-summary.dto-mapper';
import { UserSummaryDto } from '@application/dtos/user/user-summary.dto';

const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;

@Injectable()
export class ManageAccessControlUseCase {
  constructor(
    @Inject(ACCESS_CONTROL_REPOSITORY) private readonly repository: AccessControlRepository,
    @Inject(ROLE_PERMISSION_CACHE_REFRESHER) private readonly cacheRefresher: RolePermissionCacheRefresherPort,
  ) {}

  listUsers(): Promise<UserSummaryDto[]> {
    return this.repository.listUsers();
  }

  async listRoles(): Promise<RoleSummaryDto[]> {
    const roles = await this.repository.listRoles();
    return roles.map(role => RoleSummaryDtoMapper.toDto(role));
  }

  async createRole(name: string, description: string, actorUserId: string, requestId: string): Promise<RoleSummary> {
    const normalizedName = name.trim().toLowerCase();
    if (!ROLE_NAME_PATTERN.test(normalizedName)) {
      throw new AccessControlConflictError('Role names must be 2-64 lowercase letters, digits, underscores, or hyphens and start with a letter.');
    }
    return this.repository.createRole(normalizedName, description.trim(), actorUserId, requestId);
  }

  async assignUserRole(userId: string, roleId: string, actorUserId: string, requestId: string): Promise<void> {
    if (userId === actorUserId) {
      throw new AccessControlConflictError('Administrators cannot change their own role assignment.');
    }

    const result = await this.repository.assignUserRole(userId, roleId, actorUserId, requestId);
    await this.refreshCommittedRole(result.roleId, result.permissionsVersion, null);
  }

  removeUserRole(userId: string, actorUserId: string, requestId: string): Promise<void> {
    if (userId === actorUserId) {
      throw new AccessControlConflictError('Administrators cannot remove their own role assignment.');
    }
    return this.repository.removeUserRole(userId, actorUserId, requestId);
  }

  setUserStatus(userId: string, status: 'active' | 'disabled', actorUserId: string, requestId: string): Promise<void> {
    if (userId === actorUserId && status === 'disabled') {
      throw new AccessControlConflictError('Administrators cannot disable their own account.');
    }
    return this.repository.setUserStatus(userId, status, actorUserId, requestId);
  }

  async replaceRolePermissions(roleId: string, permissions: readonly string[], actorUserId: string, requestId: string): Promise<void> {
    if (permissions.some(permission => !isPermissionCode(permission))) {
      throw new AccessControlConflictError('The requested permission set contains an unsupported permission.');
    }

    const uniquePermissions = [...new Set(permissions)].sort();
    const result = await this.repository.replaceRolePermissions(roleId, uniquePermissions, actorUserId, requestId);
    if (!result.changed) {
      return;
    }

    await this.refreshCommittedRole(result.roleId, result.permissionsVersion, result.previousPermissionsVersion);
  }

  private async refreshCommittedRole(roleId: string, expectedVersion: string, staleVersion: string | null): Promise<void> {
    try {
      await this.cacheRefresher.refreshRole(roleId, expectedVersion, staleVersion);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'Unknown cache refresh failure.';
      throw new RolePermissionCacheRefreshError(reason);
    }
  }
}
