import { ApiProperty } from '@nestjs/swagger';

export class RoleSummaryDto {
  @ApiProperty({ description: 'The unique identifier of the role' })
  id!: string;

  @ApiProperty({ description: 'The name of the role' })
  name!: string;

  @ApiProperty({ description: 'The description of the role' })
  description!: string;

  @ApiProperty({ description: 'The active status of the role' })
  active!: boolean;

  @ApiProperty({ description: 'The version of the permissions associated with this role' })
  permissionsVersion!: string;

  @ApiProperty({ description: 'The list of permissions associated with this role' })
  permissions!: string[];
}
