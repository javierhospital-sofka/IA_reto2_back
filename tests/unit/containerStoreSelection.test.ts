/**
 * Verifies the runtime store selection in `createInventoryContainer`.
 *
 *   PP-1: DATABASE_URL set → PostgresRetailInventoryStore
 *   PP-2: DATABASE_URL absent → InMemoryRetailInventoryStore
 *   INVENTORY_STORE=memory forces the in-memory adapter regardless.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createInventoryContainer } from "../../services/inventory-service/src/main/container";
import { loadInventoryConfig } from "../../services/inventory-service/src/infrastructure/config/config";

describe("createInventoryContainer — store selection", () => {
  const originalDb = process.env.DATABASE_URL;
  const originalForce = process.env.INVENTORY_STORE;
  const originalCore = process.env.CORE_RETAIL_BASE_URL;

  beforeEach(() => {
    process.env.CORE_RETAIL_BASE_URL = "embedded";
  });

  afterEach(async () => {
    process.env.DATABASE_URL = originalDb;
    process.env.INVENTORY_STORE = originalForce;
    process.env.CORE_RETAIL_BASE_URL = originalCore;
  });

  it("PP-2: instantiates InMemoryRetailInventoryStore when DATABASE_URL is absent", () => {
    delete process.env.DATABASE_URL;
    delete process.env.INVENTORY_STORE;
    const container = createInventoryContainer({
      ...loadInventoryConfig(),
      databaseUrl: undefined,
      coreRetailBaseUrl: "embedded"
    });
    expect(container.storeKind).toBe("memory");
    expect(container.pool).toBeUndefined();
  });

  it("PP-1: instantiates PostgresRetailInventoryStore when DATABASE_URL is present", async () => {
    delete process.env.INVENTORY_STORE;
    const container = createInventoryContainer({
      ...loadInventoryConfig(),
      databaseUrl: "postgres://noop:noop@127.0.0.1:54329/noop",
      coreRetailBaseUrl: "embedded"
    });
    expect(container.storeKind).toBe("postgres");
    expect(container.pool).toBeDefined();
    // Cleanly close the test pool to avoid open handles.
    await container.pool?.end().catch(() => undefined);
  });

  it("INVENTORY_STORE=memory forces the in-memory adapter even with DATABASE_URL set", () => {
    process.env.INVENTORY_STORE = "memory";
    const container = createInventoryContainer({
      ...loadInventoryConfig(),
      databaseUrl: "postgres://x@y/z",
      coreRetailBaseUrl: "embedded"
    });
    expect(container.storeKind).toBe("memory");
  });
});
