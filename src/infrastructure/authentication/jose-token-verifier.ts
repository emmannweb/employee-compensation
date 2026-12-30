import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { IdentityProviderUnavailableError, InvalidAccessTokenError } from '@domain/errors/authentication.errors';
import { TokenVerifierPort } from '@application/ports/token-verifier.port';
import { VerifiedIdentity } from '@domain/repositories/access-control-repository';

@Injectable()
export class JoseTokenVerifier implements TokenVerifierPort {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly algorithms: string[];
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(config: ConfigService) {
    this.issuer = config.getOrThrow<string>('OIDC_ISSUER');
    this.audience = config.getOrThrow<string>('OIDC_AUDIENCE');
    this.algorithms = config
      .getOrThrow<string>('OIDC_ALGORITHMS')
      .split(',')
      .map(algorithm => algorithm.trim());
    this.jwks = createRemoteJWKSet(new URL(config.getOrThrow<string>('OIDC_JWKS_URI')), {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
    });
  }

  async verifyAccessToken(token: string): Promise<VerifiedIdentity> {
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: this.algorithms,
        requiredClaims: ['iss', 'sub', 'aud', 'exp'],
      });

      if (typeof payload.iss !== 'string' || typeof payload.sub !== 'string' || payload.sub.length === 0) {
        throw new InvalidAccessTokenError();
      }

      const emailVerified = payload.email_verified === true;
      return {
        issuer: payload.iss,
        subject: payload.sub,
        ...(emailVerified && typeof payload.email === 'string' ? { email: payload.email } : {}),
        emailVerified,
      };
    } catch (error: unknown) {
      if (error instanceof InvalidAccessTokenError) {
        throw error;
      }
      if (error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) {
        throw new IdentityProviderUnavailableError();
      }
      if (error instanceof errors.JOSEError) {
        throw new InvalidAccessTokenError();
      }
      throw new IdentityProviderUnavailableError();
    }
  }
}
