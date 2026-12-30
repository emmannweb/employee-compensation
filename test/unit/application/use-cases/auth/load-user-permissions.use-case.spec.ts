import { LoadUserPermissionsUseCase } from '@application/use-cases/permissions/load-user-permissions.use-case';
import { AccessControlRepository } from '@domain/repositories/access-control-repository';
import { RolePermissionCachePort } from '@application/ports/role-permission-cache.port';

describe('LoadUserPermissionsUseCase', () => {
  let repository: AccessControlRepository;
  let cache: RolePermissionCachePort;
  let useCase: LoadUserPermissionsUseCase;
  let getAuthorizationState: jest.Mock;
  let getRolePermissions: jest.Mock;
  let cacheGet: jest.Mock;
  let cacheSet: jest.Mock;

  beforeEach(() => {
    getAuthorizationState = jest.fn();
    getRolePermissions = jest.fn();
    cacheGet = jest.fn();
    cacheSet = jest.fn();
    repository = {
      resolveOrCreateUser: jest.fn(),
      getAuthorizationState,
      getRolePermissions,
      getUserById: jest.fn(),
      listUsers: jest.fn(),
      listRoles: jest.fn(),
      createRole: jest.fn(),
      assignUserRole: jest.fn(),
      removeUserRole: jest.fn(),
      setUserStatus: jest.fn(),
      replaceRolePermissions: jest.fn(),
      getCurrentRolePermissions: jest.fn(),
    };
    cache = {
      get: cacheGet,
      set: cacheSet,
      delete: jest.fn(),
      close: jest.fn(),
    };
    useCase = new LoadUserPermissionsUseCase(repository, cache);
  });

  it('loads PostgreSQL on a cache miss and returns permissions even if caching fails', async () => {
    getAuthorizationState.mockResolvedValue({
      userId: 'user-1',
      status: 'active',
      roleId: 'role-1',
      roleIsActive: true,
      permissionsVersion: '4',
    });
    cacheGet.mockResolvedValue({ status: 'miss' });
    getRolePermissions.mockResolvedValue({
      permissionsVersion: '4',
      permissions: ['employees:read'],
    });
    cacheSet.mockResolvedValue(false);

    await expect(useCase.execute('user-1')).resolves.toEqual(['employees:read']);
    expect(getRolePermissions).toHaveBeenCalledWith('role-1', '4');
    expect(cacheSet).toHaveBeenCalledWith('role-1', '4', ['employees:read']);
  });

  it('uses the permission snapshot from the current versioned cache key on a hit', async () => {
    getAuthorizationState.mockResolvedValue({
      userId: 'user-1',
      status: 'active',
      roleId: 'role-1',
      roleIsActive: true,
      permissionsVersion: '4',
    });
    cacheGet.mockResolvedValue({ status: 'hit', permissions: ['employees:read'] });

    await expect(useCase.execute('user-1')).resolves.toEqual(['employees:read']);
    expect(getRolePermissions).not.toHaveBeenCalled();
  });
});
