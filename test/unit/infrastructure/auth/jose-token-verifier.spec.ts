import { ConfigService } from '@nestjs/config';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createServer, Server } from 'node:http';
import { JoseTokenVerifier } from '@infrastructure/authentication/jose-token-verifier';
import { InvalidAccessTokenError } from '@domain/errors/authentication.errors';

describe('JoseTokenVerifier', () => {
  let server: Server;
  let issuer: string;
  let verifier: JoseTokenVerifier;
  let signToken: (audience?: string, emailVerified?: boolean) => Promise<string>;

  beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
    server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('The test JWKS server did not bind to a TCP port.');
    }
    const { port } = address;
    issuer = `http://127.0.0.1:${port}`;

    const config = new ConfigService({
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: 'employee-api',
      OIDC_JWKS_URI: `${issuer}/jwks`,
      OIDC_ALGORITHMS: 'RS256',
    });
    verifier = new JoseTokenVerifier(config);
    signToken = (audience = 'employee-api', emailVerified = true) =>
      new SignJWT({ email: 'user@example.com', email_verified: emailVerified })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject('zitadel-subject')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
    });
  });

  it('validates the JWKS signature and returns only a verified email', async () => {
    await expect(verifier.verifyAccessToken(await signToken())).resolves.toEqual({
      issuer,
      subject: 'zitadel-subject',
      email: 'user@example.com',
      emailVerified: true,
    });

    await expect(verifier.verifyAccessToken(await signToken('employee-api', false))).resolves.toEqual({
      issuer,
      subject: 'zitadel-subject',
      emailVerified: false,
    });
  });

  it('rejects a token with the wrong audience', async () => {
    await expect(verifier.verifyAccessToken(await signToken('another-api'))).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });
});
