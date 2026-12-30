import { Inject, Injectable } from '@nestjs/common';
import { InvalidAccessTokenError } from '@domain/errors/authentication.errors';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { AccessControlRepository, LocalUserIdentity } from '@domain/repositories/access-control-repository';
import { TOKEN_VERIFIER } from '@application/ports/application.tokens';
import { TokenVerifierPort } from '@application/ports/token-verifier.port';

@Injectable()
export class AuthenticateUserUseCase {
  constructor(
    @Inject(TOKEN_VERIFIER) private readonly tokenVerifier: TokenVerifierPort,
    @Inject(ACCESS_CONTROL_REPOSITORY) private readonly repository: AccessControlRepository,
  ) {}

  async execute(accessToken: string, bootstrapAdminSubject?: string): Promise<LocalUserIdentity> {
    if (!accessToken) {
      throw new InvalidAccessTokenError('A bearer access token is required.');
    }

    const identity = await this.tokenVerifier.verifyAccessToken(accessToken);
    return this.repository.resolveOrCreateUser(identity, bootstrapAdminSubject);
  }
}
