import { Employee } from '@domain/entities/employee.entity';
import { PaginatedResponseDto } from '@shared/pagination/paginated-response.dto';

export interface EmployeeQueryCriteria {
  pageNumber?: number;
  pageSize?: number;
}

export interface IEmployeeRepository {
  findById(id: string): Promise<Employee | null>;
  save(employee: Employee): Promise<void>;
  find(criteria: EmployeeQueryCriteria): Promise<PaginatedResponseDto<Employee>>;
}
