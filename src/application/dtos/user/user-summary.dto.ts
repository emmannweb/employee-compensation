import { ApiProperty } from '@nestjs/swagger';

export class UserSummaryDto {
  @ApiProperty({ description: 'The unique identifier of the user' })
  id!: string;

  @ApiProperty({ description: 'The issuer of the user' })
  issuer!: string;

  @ApiProperty({ description: 'The subject of the user' })
  subject!: string;

  @ApiProperty({ description: 'The email address of the user', type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ description: 'The status of the user' })
  status!: 'active' | 'disabled';

  @ApiProperty({ description: 'The role ID of the user', type: String, nullable: true })
  roleId!: string | null;

  @ApiProperty({ description: 'The role name of the user', type: String, nullable: true })
  roleName!: string | null;
}
