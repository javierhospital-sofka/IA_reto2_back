export type AppErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UPSTREAM_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly statusCode: number;

  public constructor(code: AppErrorCode, message: string, statusCode: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export const badRequest = (message: string): AppError =>
  new AppError("BAD_REQUEST", message, 400);

export const unauthorized = (message = "Bearer token is required"): AppError =>
  new AppError("UNAUTHORIZED", message, 401);

export const forbidden = (message = "Forbidden"): AppError =>
  new AppError("FORBIDDEN", message, 403);

export const notFound = (message: string): AppError =>
  new AppError("NOT_FOUND", message, 404);

export const conflict = (message: string): AppError =>
  new AppError("CONFLICT", message, 409);

export const upstreamUnavailable = (message: string): AppError =>
  new AppError("UPSTREAM_UNAVAILABLE", message, 503);
