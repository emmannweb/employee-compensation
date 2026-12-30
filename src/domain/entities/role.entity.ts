import { randomUUID } from 'node:crypto';
import { DomainValidationError } from '@domain/errors/domain.errors';
import { isPermissionCode, PermissionCode } from '@domain/service/authorization.service';

export interface RoleProperties {
  id: string;
  name: string;
  description: string;
  active: boolean;
  permissionsVersion: string;
  permissions: readonly string[];
}

export interface RolePermissionChange {
  changed: boolean;
  previousVersion: string;
  version: string;
}

const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/;

export class Role {
  private permissions: PermissionCode[];

  private constructor(
    private readonly id: string,
    private readonly name: string,
    private readonly description: string,
    private readonly active: boolean,
    private permissionsVersion: string,
    permissions: readonly PermissionCode[],
  ) {
    this.permissions = [...permissions];
  }

  static create(name: string, description: string): Role {
    const normalizedName = name.trim().toLowerCase();
    if (!ROLE_NAME_PATTERN.test(normalizedName)) {
      throw new DomainValidationError('Role names must be 2-64 lowercase letters, digits, underscores, or hyphens and start with a letter.');
    }
    return new Role(randomUUID(), normalizedName, description.trim(), true, '1', []);
  }

  static fromPersistence(properties: RoleProperties): Role {
    if (!POSITIVE_INTEGER_PATTERN.test(properties.permissionsVersion)) {
      throw new DomainValidationError('A role permission version must be a positive integer.');
    }
    if (!properties.permissions.every(isPermissionCode)) {
      throw new DomainValidationError('A role contains a permission outside the supported catalog.');
    }
    return new Role(properties.id, properties.name, properties.description, properties.active, properties.permissionsVersion, properties.permissions);
  }

  replacePermissions(permissions: readonly string[]): RolePermissionChange {
    if (!permissions.every(isPermissionCode)) {
      throw new DomainValidationError('A role can only be granted permissions in the supported catalog.');
    }
    if (new Set(permissions).size !== permissions.length) {
      throw new DomainValidationError('A role cannot contain duplicate permissions.');
    }

    const nextPermissions = [...permissions].sort();
    const previousPermissions = [...this.permissions].sort();
    const changed = nextPermissions.length !== previousPermissions.length || nextPermissions.some((permission, index) => permission !== previousPermissions[index]);
    const previousVersion = this.permissionsVersion;

    if (changed) {
      this.permissionsVersion = (BigInt(this.permissionsVersion) + 1n).toString();
      this.permissions = nextPermissions;
    }

    return { changed, previousVersion, version: this.permissionsVersion };
  }

  getId(): string {
    return this.id;
  }

  getName(): string {
    return this.name;
  }

  getDescription(): string {
    return this.description;
  }

  isActive(): boolean {
    return this.active;
  }

  getPermissionsVersion(): string {
    return this.permissionsVersion;
  }

  getPermissions(): PermissionCode[] {
    return [...this.permissions];
  }
}
