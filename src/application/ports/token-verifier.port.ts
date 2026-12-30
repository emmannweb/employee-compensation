import { VerifiedIdentity } from '@domain/repositories/access-control-repository';

export interface TokenVerifierPort {
  verifyAccessToken(token: string): Promise<VerifiedIdentity>;
}
