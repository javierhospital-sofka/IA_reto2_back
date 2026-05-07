import cors from "cors";
import express from "express";
import helmet from "helmet";
import {
  createLogger,
  createRequestLogger,
  errorHandler,
  ok
} from "../../../../packages/shared-kernel/src";
import type { CoreConfig } from "../infrastructure/config/config";
import { createAuthRoutes } from "../interfaces/http/routes/authRoutes";
import { createCatalogRoutes } from "../interfaces/http/routes/catalogRoutes";
import { createCoreContainer } from "./container";

export const createCoreApp = (config: CoreConfig): express.Express => {
  const app = express();
  const container = createCoreContainer(config);
  const logger = createLogger({ service: "core-retail-service" });

  app.use(helmet());
  app.use(cors({ exposedHeaders: ["X-Request-Id"] }));
  app.use(express.json());
  app.use(createRequestLogger(logger));

  app.get("/health", (_request, response) =>
    ok(response, { service: "core-retail-service", status: "ok" })
  );
  app.get("/ready", (_request, response) =>
    ok(response, { service: "core-retail-service", status: "ready" })
  );
  app.use("/v1", createAuthRoutes(container.authController, container.jwtService));
  app.use("/v1", createCatalogRoutes(container.catalogController));
  app.use(errorHandler);

  return app;
};
