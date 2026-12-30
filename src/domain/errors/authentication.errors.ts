export class InvalidAccessTokenError extends Error {
  constructor(message = 'The access token is invalid.') {
    super(message);
    this.name = InvalidAccessTokenError.name;
  }
}

export class IdentityProviderUnavailableError extends Error {
  constructor(message = 'The identity provider is unavailable.') {
    super(message);
    this.name = IdentityProviderUnavailableError.name;
  }
}

export class AccessControlNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = AccessControlNotFoundError.name;
  }
}

export class AccessControlConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = AccessControlConflictError.name;
  }
}

export class RolePermissionCacheRefreshError extends Error {
  constructor(reason: string) {
    super(`The database change committed, but role permission cache refresh failed: ${reason}`);
    this.name = RolePermissionCacheRefreshError.name;
  }
}
