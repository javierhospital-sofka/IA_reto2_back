import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedUser, JwtService } from "./JwtService";
import { unauthorized } from "../errors/AppError";

export type AuthenticatedRequest = Request & {
  auth?: AuthenticatedUser;
};

export const parseBearerToken = (authorizationHeader: string | undefined): string => {
  if (!authorizationHeader) {
    throw unauthorized();
  }

  const [scheme, token] = authorizationHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    throw unauthorized("Authorization header must use Bearer scheme");
  }

  return token;
};

export const createAuthMiddleware =
  (jwtService: JwtService) =>
  (request: Request, _response: Response, next: NextFunction): void => {
    try {
      const token = parseBearerToken(request.header("authorization"));
      (request as AuthenticatedRequest).auth = jwtService.verify(token);
      next();
    } catch (error) {
      next(error);
    }
  };
