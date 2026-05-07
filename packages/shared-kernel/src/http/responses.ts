import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors/AppError";

export type ApiResponse<T> = {
  data: T;
};

export type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
  };
};

export const ok = <T>(response: Response, data: T): Response<ApiResponse<T>> =>
  response.json({ data });

export const created = <T>(
  response: Response,
  data: T
): Response<ApiResponse<T>> => response.status(201).json({ data });

export const paginated = <T>(
  response: Response,
  data: T[],
  total: number,
  page = 1,
  pageSize = 20
): Response<PaginatedResponse<T>> =>
  response.json({
    data,
    pagination: { page, pageSize, total }
  });

export const asyncHandler =
  (
    handler: (
      request: Request,
      response: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (request: Request, response: Response, next: NextFunction): void => {
    handler(request, response, next).catch(next);
  };

export const errorHandler = (
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
): Response => {
  if (error instanceof ZodError) {
    return response.status(400).json({
      error: {
        code: "BAD_REQUEST",
        message: "Invalid request payload",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      }
    });
  }

  if (error instanceof AppError) {
    return response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message
      }
    });
  }

  if (error instanceof Error) {
    return response.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: error.message
      }
    });
  }

  return response.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Unexpected error"
    }
  });
};
