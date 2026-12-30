export const Permission = {
  EMPLOYEES_READ: 'employees:read',
  EMPLOYEES_CREATE: 'employees:create',
  COMPENSATION_UPDATE: 'compensation:update',
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  ROLES_READ: 'roles:read',
  ROLES_MANAGE: 'roles:manage',
} as const;

export type PermissionCode = (typeof Permission)[keyof typeof Permission];

export const PERMISSION_CODES = Object.values(Permission) as PermissionCode[];

export function isPermissionCode(value: unknown): value is PermissionCode {
  return typeof value === 'string' && PERMISSION_CODES.some(permission => permission === value);
}

export class AuthorizationService {
  hasAllPermissions(required: readonly PermissionCode[], granted: readonly PermissionCode[]): boolean {
    const grants = new Set(granted);
    return required.every(permission => grants.has(permission));
  }
}
