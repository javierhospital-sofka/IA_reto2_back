import type { Request, Response } from "express";
import { loginRequestSchema } from "../../../../../../packages/api-contracts/src";
import type { AuthenticatedRequest } from "../../../../../../packages/shared-kernel/src";
import { ok } from "../../../../../../packages/shared-kernel/src";
import type { GetCurrentUserUseCase } from "../../../application/use-cases/GetCurrentUserUseCase";
import type { LoginUseCase } from "../../../application/use-cases/LoginUseCase";

export class AuthController {
  public constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly getCurrentUserUseCase: GetCurrentUserUseCase
  ) {}

  public login = async (request: Request, response: Response): Promise<Response> => {
    const body = loginRequestSchema.parse(request.body);
    const result = await this.loginUseCase.execute(body.email, body.password);
    return ok(response, result);
  };

  public me = async (request: Request, response: Response): Promise<Response> => {
    const auth = (request as AuthenticatedRequest).auth;
    if (!auth) {
      throw new Error("Auth middleware did not attach the authenticated user");
    }

    return ok(response, this.getCurrentUserUseCase.execute(auth));
  };
}
