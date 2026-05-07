import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import {
  createAuthMiddleware,
  createJwtService,
  createLogger,
  createRequestLogger,
  errorHandler,
  ok
} from "../../../../packages/shared-kernel/src";
import type { InventoryConfig } from "../infrastructure/config/config";
import { buildOpenApiSpec } from "../interfaces/http/openapi";
import { createInventoryRoutes } from "../interfaces/http/routes/inventoryRoutes";
import { createInventoryContainer, type InventoryContainer } from "./container";

export const createInventoryAppWithContainer = (
  config: InventoryConfig
): { app: express.Express; container: InventoryContainer } => {
  const app = express();
  const container = createInventoryContainer(config);
  const logger = createLogger({ service: "inventory-service" });
  const jwtService = createJwtService({
    secret: config.jwtSecret,
    issuer: config.jwtIssuer,
    audience: config.jwtAudience
  });

  app.use(helmet());
  app.use(cors({ exposedHeaders: ["X-Request-Id"] }));
  app.use(express.json());
  app.use(createRequestLogger(logger));

  app.get("/health", (_request, response) =>
    ok(response, { service: "inventory-service", status: "ok" })
  );
  app.get("/ready", (_request, response) =>
    ok(response, { service: "inventory-service", status: "ready" })
  );

  // OpenAPI 3.1 spec generada desde Zod + Swagger UI interactiva.
  const openApiSpec = buildOpenApiSpec();
  app.get("/openapi.json", (_request, response) => response.json(openApiSpec));
  app.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      customSiteTitle: "Retail IA · Inventory API",
      customCss: ".swagger-ui .topbar { display: none }"
    })
  );

  app.use(
    "/v1",
    createAuthMiddleware(jwtService),
    createInventoryRoutes(container.inventoryController, container.demoSeedController)
  );
  app.use(errorHandler);

  return { app, container };
};

export const createInventoryApp = (config: InventoryConfig): express.Express =>
  createInventoryAppWithContainer(config).app;
