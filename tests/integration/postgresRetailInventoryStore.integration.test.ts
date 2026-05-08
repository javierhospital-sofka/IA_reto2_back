/**
 * Integration tests for PostgresRetailInventoryStore against a real Postgres.
 *
 * Skipped automatically when DATABASE_URL is not present (so `npm test`
 * doesn't fail on machines without docker-compose). To run locally:
 *
 *   docker compose -f Backend/docker-compose.yml up -d postgres db-migrate
 *   DATABASE_URL=postgres://postgres:postgres@localhost:5432/retail_local npm test
 *
 * Covers PP-4..PP-10 from `.github/specs/persistence-postgres.spec.md`.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { Pool } from "pg";
import { PostgresRetailInventoryStore } from "../../services/inventory-service/src/infrastructure/repositories/PostgresRetailInventoryStore";
import { recalculateRetailInventory } from "../../services/inventory-service/src/domain/services/retailInventoryRecalculation";
import { createIdGenerator } from "../../packages/shared-kernel/src/ids/idGenerator";
import { AppError } from "../../packages/shared-kernel/src/errors/AppError";

const databaseUrl = process.env.DATABASE_URL;
const itDb = databaseUrl ? it : it.skip;
const describeDb = databaseUrl ? describe : describe.skip;

describeDb("PostgresRetailInventoryStore (integration)", () => {
  let pool: Pool;
  let store: PostgresRetailInventoryStore;
  const ids = createIdGenerator();
  const NOW = "2026-05-08T10:00:00.000Z";

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl });
    store = new PostgresRetailInventoryStore({ pool, ids });
  });

  beforeEach(async () => {
    await store.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  itDb("PP-4: createOrReuse is idempotent by storeId", async () => {
    const inventoryId = ids.next("inv");
    const a = await store.createOrReuse({
      storeId: "store-pp-4",
      inventoryId,
      now: NOW
    });
    expect(a.reused).toBe(false);
    expect(a.inventory.inventoryId).toBe(inventoryId);

    const b = await store.createOrReuse({
      storeId: "store-pp-4",
      inventoryId: ids.next("inv"),
      now: NOW
    });
    expect(b.reused).toBe(true);
    expect(b.inventory.inventoryId).toBe(inventoryId);
    expect(await store.size()).toBe(1);
  });

  itDb("createOrReuse — secondary idempotency by idempotencyKey", async () => {
    const inventoryId = ids.next("inv");
    await store.createOrReuse({
      storeId: "store-pp-4b",
      idempotencyKey: "key-1",
      inventoryId,
      now: NOW
    });
    const second = await store.createOrReuse({
      storeId: "store-pp-4b-other",
      idempotencyKey: "key-1",
      inventoryId: ids.next("inv"),
      now: NOW
    });
    expect(second.reused).toBe(true);
    expect(second.inventory.inventoryId).toBe(inventoryId);
  });

  itDb("PP-5/PP-6: applyMutation enforces optimistic locking", async () => {
    const inventoryId = ids.next("inv");
    const created = await store.createOrReuse({
      storeId: "store-pp-5",
      inventoryId,
      now: NOW
    });
    expect(created.inventory.version).toBe(1);

    // Stale expectedVersion → CONFLICT
    await expect(
      store.applyMutation(inventoryId, 99, (current) => current, NOW)
    ).rejects.toBeInstanceOf(AppError);

    // Matching expectedVersion → version bumped to 2
    const after = await store.applyMutation(
      inventoryId,
      1,
      (current) => current,
      "2026-05-08T11:00:00.000Z"
    );
    expect(after.version).toBe(2);
    expect(after.fechaUltimaActualizacion).toBe("2026-05-08T11:00:00.000Z");
  });

  itDb("PP-10: aggregate is hydrated end-to-end across processes", async () => {
    const inventoryId = ids.next("inv");
    await store.createOrReuse({
      storeId: "store-pp-10",
      inventoryId,
      now: NOW
    });

    await store.applyMutation(
      inventoryId,
      1,
      (current) => ({
        ...current,
        productsBase: [
          {
            productId: "prd-cafe",
            nombre: "Café",
            categoria: "bebidas",
            providerId: "prv-1",
            stockInicial: 50,
            stockMinimo: 10,
            stockMaximo: 60,
            leadTimeReposicion: 3
          },
          {
            productId: "prd-incompleto",
            nombre: "Galletas",
            categoria: "snacks",
            providerId: null,
            stockInicial: null,
            stockMinimo: null,
            stockMaximo: null,
            leadTimeReposicion: null
          }
        ],
        movements: [
          {
            movementId: ids.next("mov"),
            productId: "prd-cafe",
            tipoMovimiento: "salida",
            fechaMovimiento: "2026-05-06T11:00:00.000Z",
            cantidad: 5,
            estado: "registrado",
            version: 1
          }
        ]
      }),
      NOW
    );

    // Simulate a fresh process by building a brand-new store instance
    const freshStore = new PostgresRetailInventoryStore({
      pool,
      ids: createIdGenerator()
    });
    const hydrated = await freshStore.getOrFail(inventoryId);

    expect(hydrated.productsBase).toHaveLength(2);
    expect(hydrated.movements).toHaveLength(1);
    expect(hydrated.movements[0]?.tipoMovimiento).toBe("salida");
    // Snapshots are rederived
    expect(hydrated.productSnapshots.length).toBe(2);
    // Incomplete product shows as such
    const incomplete = hydrated.productSnapshots.find(
      (p) => p.productId === "prd-incompleto"
    );
    expect(incomplete?.estadoValidacion).toBe("incomplete");
    // Recalc is consistent with pure domain function
    const expected = recalculateRetailInventory({
      products: hydrated.productsBase,
      movements: hydrated.movements,
      idFor: () => "_"
    });
    expect(hydrated.productSnapshots.length).toBe(expected.products.length);
  });

  itDb("PP-9: clear() wipes state", async () => {
    const inventoryId = ids.next("inv");
    await store.createOrReuse({
      storeId: "store-pp-9",
      inventoryId,
      now: NOW
    });
    expect(await store.size()).toBeGreaterThan(0);
    await store.clear();
    expect(await store.size()).toBe(0);
    await expect(store.getOrFail(inventoryId)).rejects.toBeInstanceOf(AppError);
  });
});
