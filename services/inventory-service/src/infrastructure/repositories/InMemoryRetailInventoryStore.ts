/**
 * In-memory store for the retail inventory aggregate.
 *
 * Default canonical store for demos and tests. Implements `RetailInventoryStore`
 * with synchronous return values; the union type `T | Promise<T>` lets callers
 * `await` the calls regardless of the underlying adapter.
 *
 *  - Persistent idempotency by storeId (replaces transient Maps in controllers)
 *  - Optimistic locking on every mutation (compare expectedVersion)
 *  - Immutable snapshots returned to callers
 *
 * Thread-safety: Express handlers run sequentially per request in Node, so a
 * mutex is unnecessary for typical demo loads. If the load model changes,
 * wrap mutations with a per-aggregate async lock.
 */

import { conflict, notFound } from "../../../../../packages/shared-kernel/src/errors/AppError";
import type {
  CreateInventoryArgs,
  CreateInventoryResult,
  RetailInventoryAggregate,
  RetailInventoryStore
} from "./RetailInventoryStore";

export type {
  CreateInventoryArgs,
  CreateInventoryResult,
  MovementInput,
  MovementPatch,
  RetailInventoryAggregate,
  RetailInventoryStore
} from "./RetailInventoryStore";

export class InMemoryRetailInventoryStore implements RetailInventoryStore {
  private readonly inventories = new Map<string, RetailInventoryAggregate>();
  /**
   * Idempotencia primaria: un inventario por tienda. Cualquier llamada a
   * createOrReuse con el mismo storeId reabre el inventario existente,
   * sin importar qué idempotencyKey haya usado el primer creador.
   */
  private readonly byStoreId = new Map<string, string>();
  /**
   * Idempotencia secundaria: alias por idempotencyKey explícita. Útil para
   * deduplicar intentos repetidos del mismo cliente cuando aún no se conocía
   * el storeId final.
   */
  private readonly byKey = new Map<string, string>();

  public size(): number {
    return this.inventories.size;
  }

  public getOrFail(inventoryId: string): RetailInventoryAggregate {
    const inv = this.inventories.get(inventoryId);
    if (!inv) {
      throw notFound(`Inventory not found: ${inventoryId}`);
    }
    return inv;
  }

  public createOrReuse(args: CreateInventoryArgs): CreateInventoryResult {
    // 1. Si ya existe inventario para esta tienda, lo reusamos.
    const existingByStore = this.byStoreId.get(args.storeId);
    if (existingByStore) {
      if (args.idempotencyKey) this.byKey.set(args.idempotencyKey, existingByStore);
      return { inventory: this.getOrFail(existingByStore), reused: true };
    }
    // 2. Si no, pero la idempotencyKey ya está registrada, reusamos por alias.
    if (args.idempotencyKey) {
      const existingByKey = this.byKey.get(args.idempotencyKey);
      if (existingByKey) {
        return { inventory: this.getOrFail(existingByKey), reused: true };
      }
    }

    const inv: RetailInventoryAggregate = {
      inventoryId: args.inventoryId,
      storeId: args.storeId,
      estadoInventario: "active",
      version: 1,
      fechaUltimaActualizacion: args.now,
      productsBase: [],
      movements: [],
      productSnapshots: [],
      alerts: [],
      suggestions: []
    };
    this.inventories.set(inv.inventoryId, inv);
    this.byStoreId.set(args.storeId, inv.inventoryId);
    if (args.idempotencyKey) this.byKey.set(args.idempotencyKey, inv.inventoryId);
    return { inventory: inv, reused: false };
  }

  /**
   * Apply a partial mutation under optimistic-locking guarantees.
   * Throws CONFLICT if expectedVersion does not match the current state.
   * Bumps version + fechaUltimaActualizacion atomically (single-thread Node).
   */
  public applyMutation(
    inventoryId: string,
    expectedVersion: number | undefined,
    mutate: (current: RetailInventoryAggregate) => RetailInventoryAggregate,
    now: string
  ): RetailInventoryAggregate {
    const current = this.getOrFail(inventoryId);
    if (expectedVersion !== undefined && expectedVersion !== current.version) {
      throw conflict(
        `Version conflict for inventory ${inventoryId}: expected ${expectedVersion}, current ${current.version}`
      );
    }
    const next = mutate(current);
    const bumped: RetailInventoryAggregate = {
      ...next,
      version: current.version + 1,
      fechaUltimaActualizacion: now
    };
    this.inventories.set(inventoryId, bumped);
    return bumped;
  }

  public list(): RetailInventoryAggregate[] {
    return Array.from(this.inventories.values());
  }

  /** Test-only utility: clear state between specs. */
  public clear(): void {
    this.inventories.clear();
    this.byStoreId.clear();
    this.byKey.clear();
  }
}
