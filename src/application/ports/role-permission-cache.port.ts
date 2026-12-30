import { PermissionCode } from '@domain/service/authorization.service';

export interface CacheReadResult {
  status: 'hit' | 'miss' | 'unavailable';
  permissions?: PermissionCode[];
}

export interface RolePermissionCachePort {
  get(roleId: string, version: string): Promise<CacheReadResult>;
  set(roleId: string, version: string, permissions: readonly PermissionCode[]): Promise<boolean>;
  delete(roleId: string, version: string): Promise<boolean>;
  close(): Promise<void>;
}
