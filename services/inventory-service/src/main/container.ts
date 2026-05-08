/**
 * Wires the inventory service.
 *
 * Store selection (canonical):
 *   - DATABASE_URL set + reachable → PostgresRetailInventoryStore
 *   - Otherwise (or INVENTORY_STORE=memory)  → InMemoryRetailInventoryStore
 *
 * The legacy `PostgresInventoryRepository` + use-cases under
 * `application/use-cases/*` are kept for reference but are NOT wired. They
 * point to a deprecated dominio and tables that do not exist in BD_Local.
 * Plan de borrado en `.github/specs/persistence-postgres.spec.md`.
 */

import { Pool } from "pg";
import { createIdGenerator } from "../../../../packages/shared-kernel/src/ids/idGenerator";
import { createLogger } from "../../../../packages/shared-kernel/src/logging/logger";
import type { InventoryConfig } from "../infrastructure/config/config";
import { EmbeddedCoreCatalogClient } from "../infrastructure/http-clients/EmbeddedCoreCatalogClient";
import { HttpCoreCatalogClient } from "../infrastructure/http-clients/HttpCoreCatalogClient";
import { InMemoryRetailInventoryStore } from "../infrastructure/repositories/InMemoryRetailInventoryStore";
import { PostgresRetailInventoryStore } from "../infrastructure/repositories/PostgresRetailInventoryStore";
import type { RetailInventoryStore } from "../infrastructure/repositories/RetailInventoryStore";
import { DemoSeedController } from "../interfaces/http/controllers/DemoSeedController";
import { InventoryController } from "../interfaces/http/controllers/InventoryController";

export interface InventoryContainer {
  inventoryController: InventoryController;
  demoSeedController: DemoSeedController;
  store: RetailInventoryStore;
  storeKind: "memory" | "postgres";
  pool?: Pool;
}

export const createInventoryContainer = (config: InventoryConfig): InventoryContainer => {
  const log = createLogger({ service: "inventory-service" });
  const ids = createIdGenerator();
  const coreClient =
    config.coreRetailBaseUrl === "embedded"
      ? new EmbeddedCoreCatalogClient()
      : new HttpCoreCatalogClient(config.coreRetailBaseUrl);

  const forceMemory = process.env.INVENTORY_STORE === "memory";
  const useDatabase = !forceMemory && Boolean(config.databaseUrl);

  let store: RetailInventoryStore;
  let storeKind: "memory" | "postgres";
  let pool: Pool | undefined;

  if (useDatabase && config.databaseUrl) {
    pool = new Pool({ connectionString: config.databaseUrl });
    store = new PostgresRetailInventoryStore({ pool, ids });
    storeKind = "postgres";
    log.info({ store: "postgres" }, "inventory store: postgres");
  } else {
    store = new InMemoryRetailInventoryStore();
    storeKind = "memory";
    log.info({ store: "memory", forceMemory }, "inventory store: memory");
  }

  const inventoryController = new InventoryController(store, ids);
  const demoSeedController = new DemoSeedController(store, coreClient, ids);
  return { inventoryController, demoSeedController, store, storeKind, pool };
};
