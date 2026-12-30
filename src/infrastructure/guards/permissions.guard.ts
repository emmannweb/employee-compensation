import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LoadUserPermissionsUseCase } from '@application/use-cases/permissions/load-user-permissions.use-case';
import { AuthorizationService, PermissionCode } from '@domain/service/authorization.service';
import { AuthenticatedPrincipal } from '@infrastructure/authentication/authenticated-principal';
import { REQUIRED_PERMISSIONS } from '@infrastructure/authorization/require-permissions.decorator';

interface AuthenticatedHttpRequest {
  user?: AuthenticatedPrincipal;
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly loadUserPermissions: LoadUserPermissionsUseCase,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<PermissionCode[]>(REQUIRED_PERMISSIONS, [context.getHandler(), context.getClass()]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    if (!request.user) {
      throw new UnauthorizedException('The request has not been authenticated.');
    }

    const granted = await this.loadUserPermissions.execute(request.user.userId);
    if (!this.authorizationService.hasAllPermissions(required, granted)) {
      throw new ForbiddenException('The authenticated user does not have the required permission.');
    }
    return true;
  }
}
