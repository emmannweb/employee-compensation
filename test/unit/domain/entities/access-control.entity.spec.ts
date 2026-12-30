import { Role } from '@domain/entities/role.entity';
import { User } from '@domain/entities/user.entity';
import { DomainValidationError } from '@domain/errors/domain.errors';

describe('User', () => {
  it('starts without a role and supports role assignment and removal', () => {
    const user = User.create('https://issuer.example', 'subject-1');

    expect(user.getRoleId()).toBeNull();
    user.assignRole('role-1');
    expect(user.getRoleId()).toBe('role-1');
    user.removeRole();
    expect(user.getRoleId()).toBeNull();
  });
});

describe('Role', () => {
  it('advances its permission version only when its permission set changes', () => {
    const role = Role.create('manager', 'Compensation manager');

    expect(role.replacePermissions(['employees:read', 'compensation:update'])).toEqual({
      changed: true,
      previousVersion: '1',
      version: '2',
    });
    expect(role.replacePermissions(['compensation:update', 'employees:read'])).toEqual({
      changed: false,
      previousVersion: '2',
      version: '2',
    });
  });

  it('rejects permissions outside the catalog and duplicate grants', () => {
    const role = Role.create('manager', '');

    expect(() => role.replacePermissions(['compensation:unknown'])).toThrow(DomainValidationError);
    expect(() => role.replacePermissions(['employees:read', 'employees:read'])).toThrow(DomainValidationError);
  });
});
