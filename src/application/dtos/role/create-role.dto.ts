import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'department_manager', pattern: '^[a-z][a-z0-9_-]{1,63}$' })
  @IsString()
  @Matches(/^[a-z][a-z0-9_-]{1,63}$/)
  name!: string;

  @ApiProperty({ required: false, example: 'Manages a department team' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description = '';
}
