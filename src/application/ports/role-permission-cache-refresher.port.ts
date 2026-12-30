export interface RolePermissionCacheRefresherPort {
  refreshRole(roleId: string, expectedVersion: string, staleVersion: string | null): Promise<void>;
  refreshLatestRole(roleId: string, staleVersion: string | null): Promise<void>;
}
