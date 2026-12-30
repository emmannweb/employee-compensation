import { CanActivate, ExecutionContext, ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthenticateUserUseCase } from '@application/use-cases/user/authenticate-user.use-case';
import { IdentityProviderUnavailableError, InvalidAccessTokenError } from '@domain/errors/authentication.errors';
import { IS_PUBLIC_ROUTE } from '@infrastructure/authentication/public.decorator';
import { AuthenticatedPrincipal } from '@infrastructure/authentication/authenticated-principal';

type AuthenticatedRequest = Request & { user?: AuthenticatedPrincipal };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticateUser: AuthenticateUserUseCase,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE, [context.getHandler(), context.getClass()]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const match = typeof authorization === 'string' ? /^Bearer\s+(\S+)$/i.exec(authorization) : null;
    if (!match) {
      throw new UnauthorizedException('A bearer access token is required.');
    }

    try {
      const user = await this.authenticateUser.execute(match[1], this.config.get<string>('OIDC_BOOTSTRAP_ADMIN_SUBJECT'));
      if (user.status !== 'active') {
        throw new ForbiddenException('The local user account is disabled.');
      }
      request.user = {
        userId: user.id,
        issuer: user.issuer,
        subject: user.subject,
        email: user.email,
      };
      return true;
    } catch (error: unknown) {
      if (error instanceof InvalidAccessTokenError) {
        throw new UnauthorizedException(error.message);
      }
      if (error instanceof IdentityProviderUnavailableError) {
        throw new ServiceUnavailableException('The identity provider could not verify the access token.');
      }
      throw error;
    }
  }
}
