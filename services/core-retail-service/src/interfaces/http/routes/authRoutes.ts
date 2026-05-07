import { Router } from "express";
import type { AuthController } from "../controllers/AuthController";
import { asyncHandler, createAuthMiddleware } from "../../../../../../packages/shared-kernel/src";
import type { JwtService } from "../../../../../../packages/shared-kernel/src";

export const createAuthRoutes = (
  controller: AuthController,
  jwtService: JwtService
): Router => {
  const router = Router();

  router.post("/auth/login", asyncHandler(controller.login));
  router.get(
    "/auth/me",
    createAuthMiddleware(jwtService),
    asyncHandler(controller.me)
  );

  return router;
};
