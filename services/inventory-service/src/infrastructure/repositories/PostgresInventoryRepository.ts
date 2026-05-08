/**
 * @deprecated Legacy adapter targeting the previous domain (`Inventory` /
 * `InventoryMovement` / `inventory_product_policies`). The tables it reads
 * (`inventories`, `inventory_movements`) DO NOT exist in
 * `BD_Local/supabase/migrations/0001_initial_schema.sql`. The canonical
 * Postgres adapter is `PostgresRetailInventoryStore`. This file is retained
 * temporarily to avoid breaking transitive imports; it is not wired into
 * `container.ts`. Plan de borrado: `.github/specs/persistence-postgres.spec.md`.
 */

import { Pool } from "pg";
import type { MovementStatus } from "../../../../../packages/api-contracts/src";
import type { InventoryRepository } from "../../application/ports/InventoryRepository";
import type {
  Inventory,
  InventoryMovement,
  ProductInventoryPolicy
} from "../../domain/entities/Inventory";

type InventoryRow = {
  id: string;
  product_id: string;
  store_id: string;
  available: number;
  reserved: number;
  min_stock: number;
  target_stock: number;
  version: number;
  updated_at: Date;
};

type MovementRow = {
  id: string;
  inventory_id: string;
  product_id: string;
  store_id: string;
  type: InventoryMovement["type"];
  quantity: number;
  status: InventoryMovement["status"];
  reason: string;
  created_at: Date;
  applied_at: Date | null;
};

type PolicyRow = {
  product_id: string;
  store_id: string;
  min_stock: number;
  target_stock: number;
};

export class PostgresInventoryRepository implements InventoryRepository {
  public constructor(private readonly pool: Pool) {}

  public async createInventory(inventory: Inventory): Promise<Inventory> {
    const result = await this.pool.query<InventoryRow>(
      `insert into inventories
        (id, product_id, store_id, available, reserved, min_stock, target_stock, version, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning *`,
      [
        inventory.id,
        inventory.productId,
        inventory.storeId,
        inventory.available,
        inventory.reserved,
        inventory.minStock,
        inventory.targetStock,
        inventory.version,
        inventory.updatedAt
      ]
    );
    return mapInventory(requiredRow(result.rows[0], "inventory"));
  }

  public async findInventoryById(id: string): Promise<Inventory | undefined> {
    const result = await this.pool.query<InventoryRow>(
      "select * from inventories where id = $1",
      [id]
    );
    const row = result.rows[0];
    return row ? mapInventory(row) : undefined;
  }

  public async listInventories(): Promise<Inventory[]> {
    const result = await this.pool.query<InventoryRow>(
      "select * from inventories order by updated_at desc"
    );
    return result.rows.map(mapInventory);
  }

  public async saveInventory(inventory: Inventory): Promise<Inventory> {
    const result = await this.pool.query<InventoryRow>(
      `update inventories
       set available = $2, reserved = $3, min_stock = $4, target_stock = $5, version = $6, updated_at = $7
       where id = $1
       returning *`,
      [
        inventory.id,
        inventory.available,
        inventory.reserved,
        inventory.minStock,
        inventory.targetStock,
        inventory.version,
        inventory.updatedAt
      ]
    );
    return mapInventory(requiredRow(result.rows[0], "inventory"));
  }

  public async listProductPolicies(): Promise<ProductInventoryPolicy[]> {
    const result = await this.pool.query<PolicyRow>(
      "select product_id, store_id, min_stock, target_stock from inventory_product_policies order by product_id, store_id"
    );
    return result.rows.map(mapPolicy);
  }

  public async upsertProductPolicy(
    policy: ProductInventoryPolicy
  ): Promise<ProductInventoryPolicy> {
    const result = await this.pool.query<PolicyRow>(
      `insert into inventory_product_policies (product_id, store_id, min_stock, target_stock)
       values ($1, $2, $3, $4)
       on conflict (product_id, store_id)
       do update set min_stock = excluded.min_stock, target_stock = excluded.target_stock
       returning *`,
      [policy.productId, policy.storeId, policy.minStock, policy.targetStock]
    );
    return mapPolicy(requiredRow(result.rows[0], "product policy"));
  }

  public async listMovements(): Promise<InventoryMovement[]> {
    const result = await this.pool.query<MovementRow>(
      "select * from inventory_movements order by created_at desc"
    );
    return result.rows.map(mapMovement);
  }

  public async createMovement(
    movement: InventoryMovement
  ): Promise<InventoryMovement> {
    const result = await this.pool.query<MovementRow>(
      `insert into inventory_movements
        (id, inventory_id, product_id, store_id, type, quantity, status, reason, created_at, applied_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning *`,
      [
        movement.id,
        movement.inventoryId,
        movement.productId,
        movement.storeId,
        movement.type,
        movement.quantity,
        movement.status,
        movement.reason,
        movement.createdAt,
        movement.appliedAt ?? null
      ]
    );
    return mapMovement(requiredRow(result.rows[0], "movement"));
  }

  public async updateMovementStatus(
    id: string,
    status: MovementStatus,
    appliedAt?: string
  ): Promise<InventoryMovement | undefined> {
    const result = await this.pool.query<MovementRow>(
      "update inventory_movements set status = $2, applied_at = $3 where id = $1 returning *",
      [id, status, appliedAt ?? null]
    );
    const row = result.rows[0];
    return row ? mapMovement(row) : undefined;
  }
}

const mapInventory = (row: InventoryRow): Inventory => ({
  id: row.id,
  productId: row.product_id,
  storeId: row.store_id,
  available: row.available,
  reserved: row.reserved,
  minStock: row.min_stock,
  targetStock: row.target_stock,
  version: row.version,
  updatedAt: row.updated_at.toISOString()
});

const mapMovement = (row: MovementRow): InventoryMovement => ({
  id: row.id,
  inventoryId: row.inventory_id,
  productId: row.product_id,
  storeId: row.store_id,
  type: row.type,
  quantity: row.quantity,
  status: row.status,
  reason: row.reason,
  createdAt: row.created_at.toISOString(),
  ...(row.applied_at ? { appliedAt: row.applied_at.toISOString() } : {})
});

const mapPolicy = (row: PolicyRow): ProductInventoryPolicy => ({
  productId: row.product_id,
  storeId: row.store_id,
  minStock: row.min_stock,
  targetStock: row.target_stock
});

const requiredRow = <T>(row: T | undefined, label: string): T => {
  if (!row) {
    throw new Error(`Postgres did not return ${label}`);
  }
  return row;
};
