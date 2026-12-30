import { InfrastructureModule } from '@infrastructure/infrastructure.module';
import { Module } from '@nestjs/common';
import { ApplyCompensationUseCase } from './use-cases/employee/apply-compensation.use-case';
import { CreateEmployeeUseCase } from './use-cases/employee/create-employee.use-case';
import { FindEmployeesUseCase } from './use-cases/employee/find-employees.use-case';
import { FindEmployeeByIdUseCase } from './use-cases/employee/find-employee-by-id.use-case';
import { AuthenticateUserUseCase } from './use-cases/user/authenticate-user.use-case';
import { LoadUserPermissionsUseCase } from './use-cases/permissions/load-user-permissions.use-case';
import { GetCurrentUserUseCase } from './use-cases/user/get-current-user.use-case';
import { ManageAccessControlUseCase } from './use-cases/role/manage-access-control.use-case';

@Module({
  imports: [InfrastructureModule],
  providers: [
    ApplyCompensationUseCase,
    CreateEmployeeUseCase,
    FindEmployeesUseCase,
    FindEmployeeByIdUseCase,
    AuthenticateUserUseCase,
    LoadUserPermissionsUseCase,
    GetCurrentUserUseCase,
    ManageAccessControlUseCase,
  ],
  exports: [
    ApplyCompensationUseCase,
    CreateEmployeeUseCase,
    FindEmployeesUseCase,
    FindEmployeeByIdUseCase,
    AuthenticateUserUseCase,
    LoadUserPermissionsUseCase,
    GetCurrentUserUseCase,
    ManageAccessControlUseCase,
  ],
})
export class ApplicationModule {}
