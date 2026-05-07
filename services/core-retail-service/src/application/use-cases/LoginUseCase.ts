import type {
  AuthenticatedUser,
  JwtService
} from "../../../../../packages/shared-kernel/src";
import { unauthorized } from "../../../../../packages/shared-kernel/src";
import type { UserRepository } from "../ports/UserRepository";

export type LoginResult = {
  accessToken: string;
  tokenType: "Bearer";
  user: AuthenticatedUser;
};

export class LoginUseCase {
  public constructor(
    private readonly users: UserRepository,
    private readonly jwtService: JwtService
  ) {}

  public async execute(email: string, password: string): Promise<LoginResult> {
    const user = await this.users.findByEmail(email);
    if (!user || user.password !== password) {
      throw unauthorized("Invalid email or password");
    }

    const authenticatedUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      displayName: user.displayName
    };

    return {
      accessToken: this.jwtService.sign(authenticatedUser),
      tokenType: "Bearer",
      user: authenticatedUser
    };
  }
}
