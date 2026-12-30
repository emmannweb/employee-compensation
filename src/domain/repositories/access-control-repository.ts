import { PermissionCode } from '@domain/service/authorization.service';

export interface VerifiedIdentity {
  issuer: string;
  subject: string;
  email?: string;
  emailVerified: boolean;
}

export interface LocalUserIdentity {
  id: string;
  issuer: string;
  subject: string;
  email: string | null;
  status: 'active' | 'disabled';
}

export interface UserAuthorizationState {
  userId: string;
  status: 'active' | 'disabled';
  roleId: string | null;
  roleIsActive: boolean;
  permissionsVersion: string | null;
}

export interface RolePermissionSnapshot {
  permissionsVersion: string;
  permissions: PermissionCode[];
}

export interface UserSummary {
  id: string;
  issuer: string;
  subject: string;
  email: string | null;
  status: 'active' | 'disabled';
  roleId: string | null;
  roleName: string | null;
}

export interface RoleSummary {
  id: string;
  name: string;
  description: string;
  active: boolean;
  permissionsVersion: string;
  permissions: PermissionCode[];
}

export interface MutationResult {
  roleId: string;
  permissionsVersion: string;
}

export interface RolePermissionUpdateResult extends MutationResult {
  changed: boolean;
  previousPermissionsVersion: string | null;
}

export interface AccessControlRepository {
  resolveOrCreateUser(identity: VerifiedIdentity, bootstrapAdminSubject?: string): Promise<LocalUserIdentity>;
  getAuthorizationState(userId: string): Promise<UserAuthorizationState | null>;
  getRolePermissions(roleId: string, expectedVersion: string): Promise<RolePermissionSnapshot | null>;
  getUserById(userId: string): Promise<UserSummary | null>;
  listUsers(): Promise<UserSummary[]>;
  listRoles(): Promise<RoleSummary[]>;
  createRole(name: string, description: string, actorUserId: string, requestId: string): Promise<RoleSummary>;
  assignUserRole(userId: string, roleId: string, actorUserId: string, requestId: string): Promise<MutationResult>;
  removeUserRole(userId: string, actorUserId: string, requestId: string): Promise<void>;
  setUserStatus(userId: string, status: 'active' | 'disabled', actorUserId: string, requestId: string): Promise<void>;
  replaceRolePermissions(roleId: string, permissions: readonly string[], actorUserId: string, requestId: string): Promise<RolePermissionUpdateResult>;
  getCurrentRolePermissions(roleId: string): Promise<RolePermissionSnapshot>;
}
