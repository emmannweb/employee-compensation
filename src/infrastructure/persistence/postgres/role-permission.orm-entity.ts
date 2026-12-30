import { Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('role_permissions')
@Index('idx_role_permissions_permission_code', ['permissionCode'])
export class RolePermissionOrmEntity {
  @PrimaryColumn({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  @PrimaryColumn({ name: 'permission_code', type: 'varchar', length: 120 })
  permissionCode!: string;
}
