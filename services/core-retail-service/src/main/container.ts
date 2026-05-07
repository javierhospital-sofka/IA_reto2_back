import { Pool } from "pg";
import { createIdGenerator, createJwtService } from "../../../../packages/shared-kernel/src";
import { LoginUseCase } from "../application/use-cases/LoginUseCase";
import { GetCurrentUserUseCase } from "../application/use-cases/GetCurrentUserUseCase";
import type { CoreConfig } from "../infrastructure/config/config";
import { InMemoryCatalogRepository } from "../infrastructure/repositories/InMemoryCatalogRepository";
import { InMemoryUserRepository } from "../infrastructure/repositories/InMemoryUserRepository";
import { PostgresCatalogRepository } from "../infrastructure/repositories/PostgresCatalogRepository";
import { PostgresUserRepository } from "../infrastructure/repositories/PostgresUserRepository";
import { AuthController } from "../interfaces/http/controllers/AuthController";
import { CatalogController } from "../interfaces/http/controllers/CatalogController";

export const createCoreContainer = (config: CoreConfig) => {
  const pool = config.databaseUrl ? new Pool({ connectionString: config.databaseUrl }) : undefined;
  const catalogs = pool
    ? new PostgresCatalogRepository(pool)
    : new InMemoryCatalogRepository();
  const users = pool
    ? new PostgresUserRepository(pool)
    : new InMemoryUserRepository(config.demoUserEmail, config.demoUserPassword);
  const jwtService = createJwtService({
    secret: config.jwtSecret,
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
    expiresIn: config.jwtExpiresIn
  });

  const authController = new AuthController(
    new LoginUseCase(users, jwtService),
    new GetCurrentUserUseCase()
  );
  const catalogController = new CatalogController(catalogs, createIdGenerator());

  return {
    authController,
    catalogController,
    jwtService
  };
};
