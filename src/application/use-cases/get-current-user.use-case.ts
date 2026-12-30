import { Inject, Injectable } from '@nestjs/common';
import { ACCESS_CONTROL_REPOSITORY } from '@domain/tokens/access-control.repository.token';
import { AccessControlRepository, UserSummary } from '@domain/repositories/access-control-repository';
import { AccessControlNotFoundError } from '@domain/errors/authentication.errors';

@Injectable()
export class GetCurrentUserUseCase {
  constructor(@Inject(ACCESS_CONTROL_REPOSITORY) private readonly repository: AccessControlRepository) {}

  async execute(userId: string): Promise<UserSummary> {
    const user = await this.repository.getUserById(userId);
    if (!user) {
      throw new AccessControlNotFoundError('The local user does not exist.');
    }
    return user;
  }
}
