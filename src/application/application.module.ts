import { InfrastructureModule } from '@infrastructure/infrastructure.module';
import { Module } from '@nestjs/common';
import { ApplyCompensationUseCase } from './use-cases/apply-compensation.use-case';
import { CreateEmployeeUseCase } from './use-cases/create-employee.use-case';
import { FindEmployeesUseCase } from './use-cases/find-employees.use-case';
import { FindEmployeeByIdUseCase } from './use-cases/find-employee-by-id.use-case';
import { AuthenticateUserUseCase } from './use-cases/authenticate-user.use-case';
import { LoadUserPermissionsUseCase } from './use-cases/load-user-permissions.use-case';
import { GetCurrentUserUseCase } from './use-cases/get-current-user.use-case';
import { ManageAccessControlUseCase } from './use-cases/manage-access-control.use-case';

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
