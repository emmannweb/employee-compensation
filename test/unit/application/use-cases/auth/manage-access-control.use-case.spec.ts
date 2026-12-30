import { ManageAccessControlUseCase } from '@application/use-cases/role/manage-access-control.use-case';
import { AccessControlRepository, RoleSummary } from '@domain/repositories/access-control-repository';
import { RolePermissionCacheRefresherPort } from '@application/ports/role-permission-cache-refresher.port';

describe('ManageAccessControlUseCase', () => {
  let repository: AccessControlRepository;
  let refresher: RolePermissionCacheRefresherPort;
  let useCase: ManageAccessControlUseCase;
  let replaceRolePermissions: jest.Mock;
  let refresh: jest.Mock;

  beforeEach(() => {
    replaceRolePermissions = jest.fn();
    refresh = jest.fn();
    repository = {
      resolveOrCreateUser: jest.fn(),
      getAuthorizationState: jest.fn(),
      getRolePermissions: jest.fn(),
      getUserById: jest.fn(),
      listUsers: jest.fn(),
      listRoles: jest.fn(),
      createRole: jest.fn(),
      assignUserRole: jest.fn(),
      removeUserRole: jest.fn(),
      setUserStatus: jest.fn(),
      replaceRolePermissions,
      getCurrentRolePermissions: jest.fn(),
    };
    refresher = {
      refreshRole: refresh,
      refreshLatestRole: jest.fn(),
    };
    useCase = new ManageAccessControlUseCase(repository, refresher);
  });

  it('refreshes Redis after the permission update commits', async () => {
    replaceRolePermissions.mockImplementation(() => {
      return Promise.resolve({
        roleId: 'role-1',
        permissionsVersion: '5',
        previousPermissionsVersion: '4',
        changed: true,
      });
    });
    refresh.mockResolvedValue(undefined);

    await useCase.replaceRolePermissions('role-1', ['employees:read'], 'admin-1', 'request-1');

    expect(refresh).toHaveBeenCalledWith('role-1', '5', '4');
  });

  it('maps listed roles to DTOs without losing bigint permission versions', async () => {
    const roles: RoleSummary[] = [
      {
        id: 'role-1',
        name: 'administrator',
        description: 'Administrative access',
        active: true,
        permissionsVersion: '9007199254740993',
        permissions: ['employees:read'],
      },
    ];
    jest.spyOn(repository, 'listRoles').mockResolvedValue(roles);

    await expect(useCase.listRoles()).resolves.toEqual([
      {
        id: 'role-1',
        name: 'administrator',
        description: 'Administrative access',
        active: true,
        permissionsVersion: '9007199254740993',
        permissions: ['employees:read'],
      },
    ]);
  });

  it('reports that the database change committed when Redis refresh fails', async () => {
    replaceRolePermissions.mockResolvedValue({
      roleId: 'role-1',
      permissionsVersion: '5',
      previousPermissionsVersion: '4',
      changed: true,
    });
    refresh.mockRejectedValue(new Error('Redis unavailable'));

    await expect(useCase.replaceRolePermissions('role-1', ['employees:read'], 'admin-1', 'request-1')).rejects.toThrow(
      'The database change committed, but role permission cache refresh failed: Redis unavailable',
    );
  });
});
