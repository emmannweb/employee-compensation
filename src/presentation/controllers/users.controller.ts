import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Put, Body, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { GetCurrentUserUseCase } from '@application/use-cases/user/get-current-user.use-case';
import { ManageAccessControlUseCase } from '@application/use-cases/role/manage-access-control.use-case';
import { Permission } from '@domain/service/authorization.service';
import { RequirePermissions } from '@infrastructure/authorization/require-permissions.decorator';
import { AuthenticatedPrincipal } from '@infrastructure/authentication/authenticated-principal';
import { AssignUserRoleDto } from '@application/dtos/role/assign-user-role.dto';
import { UpdateUserStatusDto } from '@application/dtos/auth/update-user-status.dto';
import { Request } from 'express';
import { UserSummaryDto } from '@application/dtos/user/user-summary.dto';

type AuthenticatedRequest = Request & {
  id?: string | number;
  user: AuthenticatedPrincipal;
};

function requestId(request: AuthenticatedRequest): string {
  return request.id === undefined ? 'unknown' : String(request.id);
}

@ApiTags('users')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Missing or invalid OIDC access token.' })
@ApiForbiddenResponse({ description: 'The caller lacks the required permission.' })
@Controller('users')
export class UsersController {
  constructor(
    private readonly getCurrentUser: GetCurrentUserUseCase,
    private readonly accessControl: ManageAccessControlUseCase,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated local user profile' })
  async me(@Req() request: AuthenticatedRequest) {
    return this.getCurrentUser.execute(request.user.userId);
  }

  @Get()
  @RequirePermissions(Permission.USERS_READ)
  @ApiOperation({ summary: 'List local users and their assigned roles' })
  @ApiOkResponse({ type: UserSummaryDto, isArray: true })
  async listUsers(): Promise<UserSummaryDto[]> {
    return this.accessControl.listUsers();
  }

  @Put(':id/role')
  @RequirePermissions(Permission.USERS_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'User role assigned.' })
  @ApiOperation({ summary: 'Assign an active role to a user' })
  async assignRole(@Param('id', new ParseUUIDPipe({ version: '4' })) userId: string, @Body() dto: AssignUserRoleDto, @Req() request: AuthenticatedRequest): Promise<void> {
    await this.accessControl.assignUserRole(userId, dto.roleId, request.user.userId, requestId(request));
  }

  @Delete(':id/role')
  @RequirePermissions(Permission.USERS_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'User role removed.' })
  @ApiOperation({ summary: 'Remove a user role and revoke role-based permissions' })
  async removeRole(@Param('id', new ParseUUIDPipe({ version: '4' })) userId: string, @Req() request: AuthenticatedRequest): Promise<void> {
    await this.accessControl.removeUserRole(userId, request.user.userId, requestId(request));
  }

  @Patch(':id/status')
  @RequirePermissions(Permission.USERS_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'User status updated.' })
  @ApiOperation({ summary: 'Enable or disable a local user' })
  async setStatus(@Param('id', new ParseUUIDPipe({ version: '4' })) userId: string, @Body() dto: UpdateUserStatusDto, @Req() request: AuthenticatedRequest): Promise<void> {
    await this.accessControl.setUserStatus(userId, dto.status, request.user.userId, requestId(request));
  }
}
