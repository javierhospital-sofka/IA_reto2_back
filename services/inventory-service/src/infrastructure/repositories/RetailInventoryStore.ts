/**
 * Common interface for the retail inventory aggregate store.
 *
 * Two adapters implement this contract:
 *   - InMemoryRetailInventoryStore (canonical default — no DATABASE_URL)
 *   - PostgresRetailInventoryStore (canonical when DATABASE_URL is set)
 *
 * The interface uses union types `T | Promise<T>` so the in-memory adapter
 * can keep its synchronous shape (preserves existing tests) while the
 * Postgres adapter returns Promises naturally. Callers always use `await`,
 * which is a no-op on plain values.
 */

import type {
  RetailMovimientoEstado,
  RetailMovimientoTipo
} from "../../../../../packages/api-contracts/src/retailContracts";
import type {
  RetailProductoBase,
  RetailProductoSnapshot,
  RetailMovimientoSnapshot,
  RetailAlertaSnapshot,
  RetailSugerenciaSnapshot
} from "../../domain/services/retailInventoryRecalculation";

export interface RetailInventoryAggregate {
  inventoryId: string;
  storeId: string;
  estadoInventario: "active" | "optimized";
  version: number;
  fechaUltimaActualizacion: string;
  productsBase: RetailProductoBase[];
  movements: RetailMovimientoSnapshot[];
  productSnapshots: RetailProductoSnapshot[];
  alerts: RetailAlertaSnapshot[];
  suggestions: RetailSugerenciaSnapshot[];
}

export interface CreateInventoryArgs {
  storeId: string;
  idempotencyKey?: string;
  inventoryId: string;
  now: string;
}

export interface CreateInventoryResult {
  inventory: RetailInventoryAggregate;
  reused: boolean;
}

export interface MovementInput {
  productId: string;
  tipoMovimiento: RetailMovimientoTipo;
  fechaMovimiento: string;
  cantidad: number;
  origen?: string;
  destino?: string;
}

export interface MovementPatch {
  tipoMovimiento?: RetailMovimientoTipo;
  fechaMovimiento?: string;
  cantidad?: number;
  origen?: string;
  destino?: string;
  estado?: RetailMovimientoEstado;
  expectedVersion: number;
}

export type MaybePromise<T> = T | Promise<T>;

export interface RetailInventoryStore {
  size(): MaybePromise<number>;
  getOrFail(inventoryId: string): MaybePromise<RetailInventoryAggregate>;
  createOrReuse(args: CreateInventoryArgs): MaybePromise<CreateInventoryResult>;
  applyMutation(
    inventoryId: string,
    expectedVersion: number | undefined,
    mutate: (current: RetailInventoryAggregate) => RetailInventoryAggregate,
    now: string
  ): MaybePromise<RetailInventoryAggregate>;
  list(): MaybePromise<RetailInventoryAggregate[]>;
  clear(): MaybePromise<void>;
}
