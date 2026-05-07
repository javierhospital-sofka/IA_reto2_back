import type {
  Inventory,
  InventoryMovement,
  ProductInventoryPolicy
} from "../../domain/entities/Inventory";
import type { MovementStatus } from "../../../../../packages/api-contracts/src";

export type InventoryRepository = {
  createInventory(inventory: Inventory): Promise<Inventory>;
  findInventoryById(id: string): Promise<Inventory | undefined>;
  listInventories(): Promise<Inventory[]>;
  saveInventory(inventory: Inventory): Promise<Inventory>;
  listProductPolicies(): Promise<ProductInventoryPolicy[]>;
  upsertProductPolicy(policy: ProductInventoryPolicy): Promise<ProductInventoryPolicy>;
  listMovements(): Promise<InventoryMovement[]>;
  createMovement(movement: InventoryMovement): Promise<InventoryMovement>;
  updateMovementStatus(
    id: string,
    status: MovementStatus,
    appliedAt?: string
  ): Promise<InventoryMovement | undefined>;
};
