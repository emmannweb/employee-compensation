import { ConnectionModule } from './connection/postgres-connection.module';
import { Module } from '@nestjs/common';
import { EmployeeOrmEntity } from '../persistence/postgres/employee.orm-entity';
import { OutboxOrmEntity } from '../persistence/postgres/outbox.orm-entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CompensationOrmEntity } from '@infrastructure/persistence/postgres/compensation.orm-entity';
import { UserOrmEntity } from '@infrastructure/persistence/postgres/user.orm-entity';
import { RoleOrmEntity } from '@infrastructure/persistence/postgres/role.orm-entity';
import { PermissionOrmEntity } from '@infrastructure/persistence/postgres/permission.orm-entity';
import { RolePermissionOrmEntity } from '@infrastructure/persistence/postgres/role-permission.orm-entity';
import { AccessAuditLogOrmEntity } from '@infrastructure/persistence/postgres/access-audit-log.orm-entity';

@Module({
  imports: [
    ConnectionModule,
    TypeOrmModule.forFeature([EmployeeOrmEntity, CompensationOrmEntity, OutboxOrmEntity, UserOrmEntity, RoleOrmEntity, PermissionOrmEntity, RolePermissionOrmEntity, AccessAuditLogOrmEntity]),
  ],
  exports: [ConnectionModule],
})
export class DatabaseModule {}
