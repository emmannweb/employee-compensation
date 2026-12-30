import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsIn } from 'class-validator';
import { PERMISSION_CODES } from '@domain/service/authorization.service';

export class ReplaceRolePermissionsDto {
  @ApiProperty({ type: [String], enum: PERMISSION_CODES, example: ['employees:read', 'compensation:update'] })
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSION_CODES, { each: true })
  permissions!: string[];
}
