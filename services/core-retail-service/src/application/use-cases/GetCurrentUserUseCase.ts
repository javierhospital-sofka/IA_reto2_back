import type { AuthenticatedUser } from "../../../../../packages/shared-kernel/src";

export class GetCurrentUserUseCase {
  public execute(user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}
