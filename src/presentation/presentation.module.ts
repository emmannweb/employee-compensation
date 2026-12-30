import { ApplicationModule } from '@application/application.module';
import { Module } from '@nestjs/common';
import { EmployeeController } from './controllers/employee.controller';
import { UsersController } from './controllers/users.controller';
import { RolesController } from './controllers/roles.controller';

@Module({
  imports: [ApplicationModule],
  controllers: [EmployeeController, UsersController, RolesController],
})
export class PresentationModule {}
