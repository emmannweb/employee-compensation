import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { ManageAccessControlUseCase } from '@application/use-cases/role/manage-access-control.use-case';
import { Permission } from '@domain/service/authorization.service';
import { RequirePermissions } from '@infrastructure/authorization/require-permissions.decorator';
import { AuthenticatedPrincipal } from '@infrastructure/authentication/authenticated-principal';
import { CreateRoleDto } from '@application/dtos/role/create-role.dto';
import { ReplaceRolePermissionsDto } from '@application/dtos/role/replace-role-permissions.dto';
import { RoleSummaryDto } from '@application/dtos/role/role-summary.dto';

type AuthenticatedRequest = Request & {
  id?: string | number;
  user: AuthenticatedPrincipal;
};

function requestId(request: AuthenticatedRequest): string {
  return request.id === undefined ? 'unknown' : String(request.id);
}

@ApiTags('roles')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Missing or invalid OIDC access token.' })
@ApiForbiddenResponse({ description: 'The caller lacks the required permission.' })
@Controller('roles')
export class RolesController {
  constructor(private readonly accessControl: ManageAccessControlUseCase) {}

  @Get()
  @RequirePermissions(Permission.ROLES_READ)
  @ApiOperation({ summary: 'List roles and registered permissions' })
  @ApiOkResponse({ type: RoleSummaryDto, isArray: true })
  async listRoles(): Promise<RoleSummaryDto[]> {
    return this.accessControl.listRoles();
  }

  @Post()
  @RequirePermissions(Permission.ROLES_MANAGE)
  @ApiOperation({ summary: 'Create an empty role' })
  @ApiCreatedResponse({ description: 'Role created.' })
  async createRole(@Body() dto: CreateRoleDto, @Req() request: AuthenticatedRequest) {
    return this.accessControl.createRole(dto.name, dto.description, request.user.userId, requestId(request));
  }

  @Put(':id/permissions')
  @RequirePermissions(Permission.ROLES_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Role permissions replaced.' })
  @ApiOperation({ summary: 'Replace a role permission set' })
  async replacePermissions(@Param('id', new ParseUUIDPipe({ version: '4' })) roleId: string, @Body() dto: ReplaceRolePermissionsDto, @Req() request: AuthenticatedRequest): Promise<void> {
    await this.accessControl.replaceRolePermissions(roleId, dto.permissions, request.user.userId, requestId(request));
  }
}
