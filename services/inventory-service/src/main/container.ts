/**
 * Wires the inventory service.
 *
 * Note: the legacy use-cases + Postgres repository are kept under
 * `application/use-cases/*` and `infrastructure/repositories/*` for reference,
 * but the canonical path for the brief acceptance scenario is the in-memory
 * retail inventory store + the new HTTP controller. This is consistent with
 * the brief restriction that mocks are allowed and clarity is prioritised.
 */

import { createIdGenerator } from "../../../../packages/shared-kernel/src/ids/idGenerator";
import type { InventoryConfig } from "../infrastructure/config/config";
import { EmbeddedCoreCatalogClient } from "../infrastructure/http-clients/EmbeddedCoreCatalogClient";
import { HttpCoreCatalogClient } from "../infrastructure/http-clients/HttpCoreCatalogClient";
import { InMemoryRetailInventoryStore } from "../infrastructure/repositories/InMemoryRetailInventoryStore";
import { DemoSeedController } from "../interfaces/http/controllers/DemoSeedController";
import { InventoryController } from "../interfaces/http/controllers/InventoryController";

export interface InventoryContainer {
  inventoryController: InventoryController;
  demoSeedController: DemoSeedController;
  store: InMemoryRetailInventoryStore;
}

export const createInventoryContainer = (config: InventoryConfig): InventoryContainer => {
  const store = new InMemoryRetailInventoryStore();
  const ids = createIdGenerator();
  const coreClient =
    config.coreRetailBaseUrl === "embedded"
      ? new EmbeddedCoreCatalogClient()
      : new HttpCoreCatalogClient(config.coreRetailBaseUrl);
  const inventoryController = new InventoryController(store, ids);
  const demoSeedController = new DemoSeedController(store, coreClient, ids);
  return { inventoryController, demoSeedController, store };
};
