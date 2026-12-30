import { validateEnvironment } from '@shared/config/environment.validation';

describe('validateEnvironment', () => {
  it('lists all missing OIDC and Redis settings together', () => {
    expect(() => validateEnvironment({})).toThrow('Missing required environment variables: OIDC_ISSUER, OIDC_AUDIENCE, OIDC_JWKS_URI, OIDC_ALGORITHMS, REDIS_URL.');
  });

  it('accepts a complete development configuration and applies the cache TTL default', () => {
    const environment = validateEnvironment({
      OIDC_ISSUER: 'https://id.example.test',
      OIDC_AUDIENCE: 'employee-api',
      OIDC_JWKS_URI: 'https://id.example.test/oauth/v2/keys',
      OIDC_ALGORITHMS: 'RS256',
      REDIS_URL: 'redis://localhost:6379',
    });

    expect(environment.AUTHZ_PERMISSION_CACHE_TTL_SECONDS).toBe(300);
    expect(environment.DB_SYNCHRONIZE).toBe(false);
  });

  it('allows schema synchronization only in non-production environments', () => {
    expect(
      validateEnvironment({
        NODE_ENV: 'development',
        DB_SYNCHRONIZE: 'true',
        OIDC_ISSUER: 'https://id.example.test',
        OIDC_AUDIENCE: 'employee-api',
        OIDC_JWKS_URI: 'https://id.example.test/oauth/v2/keys',
        OIDC_ALGORITHMS: 'RS256',
        REDIS_URL: 'redis://localhost:6379',
      }).DB_SYNCHRONIZE,
    ).toBe(true);

    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DB_SYNCHRONIZE: 'true',
        OIDC_ISSUER: 'https://id.example.test',
        OIDC_AUDIENCE: 'employee-api',
        OIDC_JWKS_URI: 'https://id.example.test/oauth/v2/keys',
        OIDC_ALGORITHMS: 'RS256',
        REDIS_URL: 'rediss://redis.example.test:6379',
      }),
    ).toThrow('DB_SYNCHRONIZE cannot be enabled in production.');
  });
});
