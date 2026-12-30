import { SetMetadata } from '@nestjs/common';
import { PermissionCode } from '@domain/service/authorization.service';

export const REQUIRED_PERMISSIONS = 'requiredPermissions';

export const RequirePermissions = (...permissions: PermissionCode[]): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_PERMISSIONS, permissions);
