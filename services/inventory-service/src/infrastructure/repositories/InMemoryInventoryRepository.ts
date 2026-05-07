import type { MovementStatus } from "../../../../../packages/api-contracts/src";
import type { InventoryRepository } from "../../application/ports/InventoryRepository";
import type {
  Inventory,
  InventoryMovement,
  ProductInventoryPolicy
} from "../../domain/entities/Inventory";

export class InMemoryInventoryRepository implements InventoryRepository {
  private readonly inventories = new Map<string, Inventory>();
  private readonly movements = new Map<string, InventoryMovement>();
  private readonly policies = new Map<string, ProductInventoryPolicy>();

  public async createInventory(inventory: Inventory): Promise<Inventory> {
    this.inventories.set(inventory.id, inventory);
    return inventory;
  }

  public async findInventoryById(id: string): Promise<Inventory | undefined> {
    return this.inventories.get(id);
  }

  public async listInventories(): Promise<Inventory[]> {
    return [...this.inventories.values()];
  }

  public async saveInventory(inventory: Inventory): Promise<Inventory> {
    this.inventories.set(inventory.id, inventory);
    return inventory;
  }

  public async listProductPolicies(): Promise<ProductInventoryPolicy[]> {
    return [...this.policies.values()];
  }

  public async upsertProductPolicy(
    policy: ProductInventoryPolicy
  ): Promise<ProductInventoryPolicy> {
    this.policies.set(policyKey(policy.productId, policy.storeId), policy);
    return policy;
  }

  public async listMovements(): Promise<InventoryMovement[]> {
    return [...this.movements.values()].sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt)
    );
  }

  public async createMovement(
    movement: InventoryMovement
  ): Promise<InventoryMovement> {
    this.movements.set(movement.id, movement);
    return movement;
  }

  public async updateMovementStatus(
    id: string,
    status: MovementStatus,
    appliedAt?: string
  ): Promise<InventoryMovement | undefined> {
    const movement = this.movements.get(id);
    if (!movement) {
      return undefined;
    }

    const updated: InventoryMovement = {
      ...movement,
      status,
      ...(appliedAt ? { appliedAt } : {})
    };
    this.movements.set(id, updated);
    return updated;
  }
}

const policyKey = (productId: string, storeId: string): string =>
  `${productId}:${storeId}`;
