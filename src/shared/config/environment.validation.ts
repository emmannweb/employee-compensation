const SUPPORTED_JWT_ALGORITHMS = new Set(['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'EdDSA']);
const REQUIRED_AUTH_ENVIRONMENT_VARIABLES = ['OIDC_ISSUER', 'OIDC_AUDIENCE', 'OIDC_JWKS_URI', 'OIDC_ALGORITHMS', 'REDIS_URL'];

function readUrl(environment: Record<string, unknown>, name: string, protocols: readonly string[]): URL {
  const value = environment[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${name} is required.`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
  if (!protocols.includes(url.protocol)) {
    throw new Error(`${name} must use one of these protocols: ${protocols.join(', ')}.`);
  }
  return url;
}

export function validateEnvironment(environment: Record<string, unknown>): Record<string, unknown> {
  const production = environment.NODE_ENV === 'production';
  const synchronizeValue = environment.DB_SYNCHRONIZE ?? 'false';
  if (synchronizeValue !== 'true' && synchronizeValue !== 'false') {
    throw new Error('DB_SYNCHRONIZE must be either true or false.');
  }
  if (production && synchronizeValue === 'true') {
    throw new Error('DB_SYNCHRONIZE cannot be enabled in production.');
  }
  const missingVariables = REQUIRED_AUTH_ENVIRONMENT_VARIABLES.filter(variable => {
    const value = environment[variable];
    return typeof value !== 'string' || value.trim().length === 0;
  });
  if (missingVariables.length > 0) {
    throw new Error(`Missing required environment variables: ${missingVariables.join(', ')}. Add them to the project-root .env file; see README.md under "Getting started".`);
  }

  const issuerValue = environment.OIDC_ISSUER;
  if (typeof issuerValue !== 'string') {
    throw new Error('OIDC_ISSUER must be a string.');
  }
  readUrl(environment, 'OIDC_ISSUER', production ? ['https:'] : ['http:', 'https:']);
  const jwksUri = readUrl(environment, 'OIDC_JWKS_URI', production ? ['https:'] : ['http:', 'https:']);
  const redisUrl = readUrl(environment, 'REDIS_URL', production ? ['rediss:'] : ['redis:', 'rediss:']);

  if (typeof environment.OIDC_AUDIENCE !== 'string' || environment.OIDC_AUDIENCE.trim().length === 0) {
    throw new Error('OIDC_AUDIENCE is required.');
  }

  if (typeof environment.OIDC_ALGORITHMS !== 'string' || environment.OIDC_ALGORITHMS.trim().length === 0) {
    throw new Error('OIDC_ALGORITHMS is required.');
  }
  const algorithms = [
    ...new Set(
      environment.OIDC_ALGORITHMS.split(',')
        .map(algorithm => algorithm.trim())
        .filter(Boolean),
    ),
  ];
  if (algorithms.length === 0 || algorithms.some(algorithm => !SUPPORTED_JWT_ALGORITHMS.has(algorithm))) {
    throw new Error(`OIDC_ALGORITHMS must contain only supported algorithms: ${[...SUPPORTED_JWT_ALGORITHMS].join(', ')}.`);
  }

  if (environment.OIDC_BOOTSTRAP_ADMIN_SUBJECT !== undefined && typeof environment.OIDC_BOOTSTRAP_ADMIN_SUBJECT !== 'string') {
    throw new Error('OIDC_BOOTSTRAP_ADMIN_SUBJECT must be a string when provided.');
  }

  const ttlValue = environment.AUTHZ_PERMISSION_CACHE_TTL_SECONDS ?? '300';
  const ttl = typeof ttlValue === 'number' ? ttlValue : Number(ttlValue);
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 300) {
    throw new Error('AUTHZ_PERMISSION_CACHE_TTL_SECONDS must be an integer from 1 to 300.');
  }

  return {
    ...environment,
    OIDC_ISSUER: issuerValue,
    OIDC_JWKS_URI: jwksUri.toString(),
    REDIS_URL: redisUrl.toString(),
    OIDC_ALGORITHMS: algorithms.join(','),
    AUTHZ_PERMISSION_CACHE_TTL_SECONDS: ttl,
    DB_SYNCHRONIZE: synchronizeValue === 'true',
  };
}
