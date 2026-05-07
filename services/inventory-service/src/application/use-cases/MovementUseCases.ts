import type {
  CreateMovementRequest,
  MovementStatus
} from "../../../../../packages/api-contracts/src";
import { badRequest, notFound, type IdGenerator } from "../../../../../packages/shared-kernel/src";
import type { InventoryMovement } from "../../domain/entities/Inventory";
import { InventoryDomainError } from "../../domain/errors/InventoryDomainError";
import { applyMovementToInventory } from "../../domain/services/inventoryCalculator";
import type { InventoryRepository } from "../ports/InventoryRepository";

export class ListMovementsUseCase {
  public constructor(private readonly inventoryRepository: InventoryRepository) {}

  public async execute(): Promise<InventoryMovement[]> {
    return this.inventoryRepository.listMovements();
  }
}

export class CreateMovementUseCase {
  public constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly ids: IdGenerator
  ) {}

  public async execute(input: CreateMovementRequest): Promise<InventoryMovement> {
    const inventory = await this.inventoryRepository.findInventoryById(input.inventoryId);
    if (!inventory) {
      throw notFound(`Inventory not found: ${input.inventoryId}`);
    }

    const movement: InventoryMovement = {
      id: this.ids.next("mov"),
      inventoryId: inventory.id,
      productId: inventory.productId,
      storeId: inventory.storeId,
      type: input.type,
      quantity: input.quantity,
      status: "pending",
      reason: input.reason,
      createdAt: new Date().toISOString()
    };

    return this.inventoryRepository.createMovement(movement);
  }
}

export class PatchMovementUseCase {
  public constructor(private readonly inventoryRepository: InventoryRepository) {}

  public async execute(id: string, status: MovementStatus): Promise<InventoryMovement> {
    const appliedAt = status === "applied" ? new Date().toISOString() : undefined;
    const movement = await this.inventoryRepository.updateMovementStatus(
      id,
      status,
      appliedAt
    );

    if (!movement) {
      throw notFound(`Movement not found: ${id}`);
    }

    if (status !== "applied") {
      return movement;
    }

    const inventory = await this.inventoryRepository.findInventoryById(movement.inventoryId);
    if (!inventory) {
      throw notFound(`Inventory not found: ${movement.inventoryId}`);
    }

    try {
      const updatedInventory = applyMovementToInventory(
        inventory,
        movement,
        appliedAt ?? new Date().toISOString()
      );
      await this.inventoryRepository.saveInventory(updatedInventory);
    } catch (error) {
      if (error instanceof InventoryDomainError) {
        throw badRequest(error.message);
      }
      throw error;
    }

    return movement;
  }
}
