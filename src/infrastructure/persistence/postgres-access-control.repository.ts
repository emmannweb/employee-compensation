import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import {
  AccessControlRepository,
  LocalUserIdentity,
  MutationResult,
  RolePermissionSnapshot,
  RolePermissionUpdateResult,
  RoleSummary,
  UserAuthorizationState,
  UserSummary,
  VerifiedIdentity,
} from '@domain/repositories/access-control-repository';
import { AccessControlConflictError, AccessControlNotFoundError } from '@domain/errors/authentication.errors';
import { UserOrmEntity } from './postgres/user.orm-entity';
import { RoleOrmEntity } from './postgres/role.orm-entity';
import { PermissionOrmEntity } from './postgres/permission.orm-entity';
import { RolePermissionOrmEntity } from './postgres/role-permission.orm-entity';
import { AccessAuditLogOrmEntity } from './postgres/access-audit-log.orm-entity';
import { isPermissionCode, PermissionCode } from '@domain/service/authorization.service';
import { User } from '@domain/entities/user.entity';
import { Role } from '@domain/entities/role.entity';

interface AuthorizationStateRow {
  userId: string;
  status: 'active' | 'disabled';
  roleId: string | null;
  roleIsActive: boolean;
  permissionsVersion: string | null;
}

interface RolePermissionRow {
  permissionsVersion: string;
  permissions: string[];
}

interface UserSummaryRow {
  id: string;
  issuer: string;
  subject: string;
  email: string | null;
  status: 'active' | 'disabled';
  roleId: string | null;
  roleName: string | null;
}

interface RoleSummaryRow {
  id: string;
  name: string;
  description: string;
  active: boolean;
  permissionsVersion: string;
  permissions: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function queryRows<T extends object>(result: unknown): T[] {
  if (!Array.isArray(result)) {
    throw new Error('The database returned an unexpected query result.');
  }
  return result.map((row: unknown) => {
    if (!isRecord(row)) {
      throw new Error('The database returned an unexpected row shape.');
    }
    return row as T;
  });
}

function mapPermissions(permissions: string[]): PermissionCode[] {
  if (!permissions.every(isPermissionCode)) {
    throw new Error('The database returned a permission code that is not in the supported catalog.');
  }
  return permissions;
}

function mapRolePermissionRow(row: RolePermissionRow): RolePermissionSnapshot {
  return {
    permissionsVersion: row.permissionsVersion,
    permissions: mapPermissions(row.permissions),
  };
}

@Injectable()
export class PostgresAccessControlRepository implements AccessControlRepository {
  constructor(private readonly dataSource: DataSource) {}

  async resolveOrCreateUser(identity: VerifiedIdentity, bootstrapAdminSubject?: string): Promise<LocalUserIdentity> {
    return this.dataSource.transaction(async manager => {
      const candidate = User.create(identity.issuer, identity.subject, identity.emailVerified ? (identity.email ?? null) : null);
      const insertResult = await manager
        .createQueryBuilder()
        .insert()
        .into(UserOrmEntity)
        .values({
          id: candidate.getId(),
          oidcIssuer: candidate.getIssuer(),
          oidcSubject: candidate.getSubject(),
          email: candidate.getEmail(),
          status: candidate.getStatus(),
          roleId: candidate.getRoleId(),
        })
        .orIgnore()
        .returning(['id'])
        .execute();
      const rawInsertResult: unknown = insertResult.raw;
      const insertedRow: unknown = Array.isArray(rawInsertResult) ? rawInsertResult[0] : undefined;

      if (insertedRow !== undefined && bootstrapAdminSubject && identity.subject === bootstrapAdminSubject) {
        if (!isRecord(insertedRow) || typeof insertedRow.id !== 'string') {
          throw new Error('The database did not return the created user identifier.');
        }
        const administrator = await manager.getRepository(RoleOrmEntity).findOne({ where: { name: 'administrator', isActive: true } });
        if (administrator) {
          await manager.getRepository(UserOrmEntity).update(insertedRow.id, { roleId: administrator.id });
        }
      }

      const user = await manager.getRepository(UserOrmEntity).findOne({
        where: { oidcIssuer: identity.issuer, oidcSubject: identity.subject },
      });
      if (!user) {
        throw new Error('The local user could not be created or resolved.');
      }

      const domainUser = User.fromPersistence({
        id: user.id,
        issuer: user.oidcIssuer,
        subject: user.oidcSubject,
        email: user.email,
        status: user.status,
        roleId: user.roleId,
      });
      if (identity.emailVerified && identity.email && user.email !== identity.email) {
        domainUser.updateVerifiedEmail(identity.email);
        user.email = domainUser.getEmail();
        await manager.save(UserOrmEntity, user);
      }

      return {
        id: domainUser.getId(),
        issuer: domainUser.getIssuer(),
        subject: domainUser.getSubject(),
        email: domainUser.getEmail(),
        status: domainUser.getStatus(),
      };
    });
  }

  async getAuthorizationState(userId: string): Promise<UserAuthorizationState | null> {
    const [row] = queryRows<AuthorizationStateRow>(
      await this.dataSource.query(
        `SELECT
         u.id AS "userId",
         u.status AS "status",
         u.role_id AS "roleId",
         COALESCE(r.is_active, false) AS "roleIsActive",
         r.permissions_version AS "permissionsVersion"
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
        [userId],
      ),
    );
    return row ?? null;
  }

  async getRolePermissions(roleId: string, expectedVersion: string): Promise<RolePermissionSnapshot | null> {
    const [row] = queryRows<RolePermissionRow>(
      await this.dataSource.query(
        `SELECT
         r.permissions_version AS "permissionsVersion",
         COALESCE(
           array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL),
           ARRAY[]::varchar[]
         ) AS "permissions"
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE r.id = $1 AND r.permissions_version = $2 AND r.is_active = true
       GROUP BY r.permissions_version`,
        [roleId, expectedVersion],
      ),
    );
    return row ? mapRolePermissionRow(row) : null;
  }

  async getUserById(userId: string): Promise<UserSummary | null> {
    const [row] = queryRows<UserSummaryRow>(
      await this.dataSource.query(
        `SELECT
         u.id,
         u.oidc_issuer AS "issuer",
         u.oidc_subject AS "subject",
         u.email,
         u.status,
         u.role_id AS "roleId",
         r.name AS "roleName"
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
        [userId],
      ),
    );
    return row ?? null;
  }

  async listUsers(): Promise<UserSummary[]> {
    return queryRows<UserSummaryRow>(
      await this.dataSource.query(
        `SELECT
         u.id,
         u.oidc_issuer AS "issuer",
         u.oidc_subject AS "subject",
         u.email,
         u.status,
         u.role_id AS "roleId",
         r.name AS "roleName"
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at, u.id`,
      ),
    );
  }

  async listRoles(): Promise<RoleSummary[]> {
    const rows = queryRows<RoleSummaryRow>(
      await this.dataSource.query(
        `SELECT
         r.id,
         r.name,
         r.description,
         r.is_active AS "active",
         r.permissions_version AS "permissionsVersion",
         COALESCE(
           array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL),
           ARRAY[]::varchar[]
         ) AS "permissions"
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       GROUP BY r.id
       ORDER BY r.name`,
      ),
    );
    return rows.map(row => ({ ...row, permissions: mapPermissions(row.permissions) }));
  }

  async createRole(name: string, description: string, actorUserId: string, requestId: string): Promise<RoleSummary> {
    try {
      return await this.dataSource.transaction(async manager => {
        const domainRole = Role.create(name, description);
        const role = manager.create(RoleOrmEntity, {
          id: domainRole.getId(),
          name: domainRole.getName(),
          description: domainRole.getDescription(),
          permissionsVersion: domainRole.getPermissionsVersion(),
          isActive: domainRole.isActive(),
        });
        const savedRole = await manager.save(RoleOrmEntity, role);
        await this.writeAudit(manager, actorUserId, 'role.created', null, savedRole.id, { name }, requestId);
        return {
          id: savedRole.id,
          name: savedRole.name,
          description: savedRole.description,
          active: savedRole.isActive,
          permissionsVersion: savedRole.permissionsVersion,
          permissions: [],
        };
      });
    } catch (error: unknown) {
      if (this.isUniqueViolation(error, 'roles')) {
        throw new AccessControlConflictError('A role with that name already exists.');
      }
      throw error;
    }
  }

  async assignUserRole(userId: string, roleId: string, actorUserId: string, requestId: string): Promise<MutationResult> {
    return this.dataSource.transaction(async manager => {
      const userRepository = manager.getRepository(UserOrmEntity);
      const target = await userRepository.findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!target) {
        throw new AccessControlNotFoundError('The user does not exist.');
      }
      const role = await manager.getRepository(RoleOrmEntity).findOne({ where: { id: roleId, isActive: true } });
      if (!role) {
        throw new AccessControlNotFoundError('The active role does not exist.');
      }

      if (target.roleId === role.id) {
        return { roleId: role.id, permissionsVersion: role.permissionsVersion };
      }

      const domainUser = User.fromPersistence({
        id: target.id,
        issuer: target.oidcIssuer,
        subject: target.oidcSubject,
        email: target.email,
        status: target.status,
        roleId: target.roleId,
      });
      const previousRoleId = target.roleId;
      domainUser.assignRole(role.id);
      target.roleId = domainUser.getRoleId();
      target.updatedAt = new Date();
      await userRepository.save(target);
      await this.writeAudit(manager, actorUserId, 'user.role_assigned', target.id, role.id, { previousRoleId, roleId: role.id }, requestId);
      return { roleId: role.id, permissionsVersion: role.permissionsVersion };
    });
  }

  async removeUserRole(userId: string, actorUserId: string, requestId: string): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const userRepository = manager.getRepository(UserOrmEntity);
      const user = await userRepository.findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) {
        throw new AccessControlNotFoundError('The user does not exist.');
      }
      if (!user.roleId) {
        return;
      }

      const domainUser = User.fromPersistence({
        id: user.id,
        issuer: user.oidcIssuer,
        subject: user.oidcSubject,
        email: user.email,
        status: user.status,
        roleId: user.roleId,
      });
      const previousRoleId = user.roleId;
      domainUser.removeRole();
      user.roleId = domainUser.getRoleId();
      user.updatedAt = new Date();
      await userRepository.save(user);
      await this.writeAudit(manager, actorUserId, 'user.role_removed', user.id, previousRoleId, { previousRoleId }, requestId);
    });
  }

  async setUserStatus(userId: string, status: 'active' | 'disabled', actorUserId: string, requestId: string): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const userRepository = manager.getRepository(UserOrmEntity);
      const user = await userRepository.findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) {
        throw new AccessControlNotFoundError('The user does not exist.');
      }
      if (user.status === status) {
        return;
      }

      const domainUser = User.fromPersistence({
        id: user.id,
        issuer: user.oidcIssuer,
        subject: user.oidcSubject,
        email: user.email,
        status: user.status,
        roleId: user.roleId,
      });
      const previousStatus = user.status;
      domainUser.setStatus(status);
      user.status = domainUser.getStatus();
      user.updatedAt = new Date();
      await userRepository.save(user);
      await this.writeAudit(manager, actorUserId, `user.${status}`, user.id, user.roleId, { previousStatus, status }, requestId);
    });
  }

  async replaceRolePermissions(roleId: string, permissions: readonly string[], actorUserId: string, requestId: string): Promise<RolePermissionUpdateResult> {
    return this.dataSource.transaction(async manager => {
      const roleRepository = manager.getRepository(RoleOrmEntity);
      const role = await roleRepository.findOne({ where: { id: roleId }, lock: { mode: 'pessimistic_write' } });
      if (!role) {
        throw new AccessControlNotFoundError('The role does not exist.');
      }
      if (!role.isActive) {
        throw new AccessControlConflictError('Permissions cannot be changed for an inactive role.');
      }

      const actor = await manager.getRepository(UserOrmEntity).findOne({ where: { id: actorUserId } });
      if (actor?.roleId === role.id) {
        throw new AccessControlConflictError('Administrators cannot edit permissions for a role assigned to themselves.');
      }

      const previousPermissions = await manager.getRepository(RolePermissionOrmEntity).find({ where: { roleId }, order: { permissionCode: 'ASC' } });
      const previousCodes = previousPermissions.map(row => row.permissionCode);
      const nextCodes = [...permissions].sort();
      const domainRole = Role.fromPersistence({
        id: role.id,
        name: role.name,
        description: role.description,
        active: role.isActive,
        permissionsVersion: role.permissionsVersion,
        permissions: previousCodes,
      });
      const permissionChange = domainRole.replacePermissions(nextCodes);
      if (!permissionChange.changed) {
        return {
          roleId,
          permissionsVersion: permissionChange.version,
          previousPermissionsVersion: permissionChange.previousVersion,
          changed: false,
        };
      }

      const validPermissions = permissions.length === 0 ? [] : await manager.getRepository(PermissionOrmEntity).find({ where: permissions.map(code => ({ code })) });
      if (validPermissions.length !== permissions.length) {
        throw new AccessControlConflictError('The requested permission set contains a permission not present in the catalog.');
      }

      await manager.getRepository(RolePermissionOrmEntity).delete({ roleId });
      if (nextCodes.length > 0) {
        await manager.getRepository(RolePermissionOrmEntity).insert(nextCodes.map(permissionCode => ({ roleId, permissionCode })));
      }

      const previousPermissionsVersion = permissionChange.previousVersion;
      await roleRepository.update({ id: roleId }, { permissionsVersion: permissionChange.version, updatedAt: new Date() });
      const updatedRole = await roleRepository.findOneByOrFail({ id: roleId });
      await this.writeAudit(manager, actorUserId, 'role.permissions_replaced', null, roleId, { previousPermissions: previousCodes, permissions: nextCodes }, requestId);

      return {
        roleId,
        permissionsVersion: updatedRole.permissionsVersion,
        previousPermissionsVersion,
        changed: true,
      };
    });
  }

  async getCurrentRolePermissions(roleId: string): Promise<RolePermissionSnapshot> {
    const [row] = queryRows<RolePermissionRow>(
      await this.dataSource.query(
        `SELECT
         r.permissions_version AS "permissionsVersion",
         COALESCE(
           array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL),
           ARRAY[]::varchar[]
         ) AS "permissions"
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE r.id = $1 AND r.is_active = true
       GROUP BY r.permissions_version`,
        [roleId],
      ),
    );
    if (!row) {
      throw new AccessControlNotFoundError('The active role does not exist.');
    }
    return mapRolePermissionRow(row);
  }

  private async writeAudit(
    manager: EntityManager,
    actorUserId: string,
    action: string,
    targetUserId: string | null,
    roleId: string | null,
    details: Record<string, unknown>,
    requestId: string,
  ): Promise<void> {
    const audit = manager.create(AccessAuditLogOrmEntity, {
      actorUserId,
      targetUserId,
      roleId,
      action,
      details,
      requestId,
    });
    await manager.save(AccessAuditLogOrmEntity, audit);
  }

  private isUniqueViolation(error: unknown, table: string): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const driverError: unknown = error.driverError;
    if (typeof driverError !== 'object' || driverError === null || !('code' in driverError) || !('table' in driverError)) {
      return false;
    }
    return driverError.code === '23505' && driverError.table === table;
  }
}
