import { RoleSummary } from '@domain/repositories/access-control-repository';
import { RoleSummaryDto } from '@application/dtos/role/role-summary.dto';

export class RoleSummaryDtoMapper {
  static toDto(role: RoleSummary): RoleSummaryDto {
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      active: role.active,
      permissionsVersion: role.permissionsVersion,
      permissions: [...role.permissions],
    };
  }
}
