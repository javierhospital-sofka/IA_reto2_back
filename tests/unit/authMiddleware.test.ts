import {
  createAuthMiddleware,
  createJwtService,
  type AuthenticatedRequest
} from "../../packages/shared-kernel/src";
import type { NextFunction, Request, Response } from "express";

const jwtConfig = {
  secret: "test-secret",
  issuer: "retail-ia-center-local",
  audience: "retail-inventory"
};

const user = {
  id: "usr-demo-admin",
  email: "admin.retail@sofka.local",
  role: "inventory_admin" as const,
  displayName: "Admin Retail"
};

const invokeMiddleware = (authorization: string | undefined) => {
  const jwtService = createJwtService(jwtConfig);
  const middleware = createAuthMiddleware(jwtService);
  const request = {
    header: (name: string) => (name === "authorization" ? authorization : undefined)
  } as Request;
  const response = {} as Response;
  const next = vi.fn() as NextFunction;

  middleware(request, response, next);

  return { jwtService, next, request: request as AuthenticatedRequest };
};

describe("auth middleware", () => {
  it("should reject requests without a bearer token", async () => {
    const { next } = invokeMiddleware(undefined);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "UNAUTHORIZED",
        statusCode: 401,
        message: "Bearer token is required"
      })
    );
  });

  it("should attach authenticated user claims for a valid bearer token", async () => {
    const jwtService = createJwtService(jwtConfig);
    const token = jwtService.sign(user);

    const result = invokeMiddleware(`Bearer ${token}`);

    expect(result.next).toHaveBeenCalledWith();
    expect(result.request.auth).toEqual(user);
  });
});
