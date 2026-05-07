import {
  calculateInventoryState,
  optimizeReplenishment,
  type InventoryState,
  type ReplenishmentSuggestion
} from "../../domain/services/inventoryCalculator";
import type { InventoryRepository } from "../ports/InventoryRepository";

export type InventorySummary = {
  totalInventories: number;
  totalAvailable: number;
  totalReserved: number;
  lowStockCount: number;
  outOfStockCount: number;
};

export class InventoryStateUseCase {
  public constructor(private readonly inventoryRepository: InventoryRepository) {}

  public async execute(): Promise<InventoryState[]> {
    const inventories = await this.inventoryRepository.listInventories();
    return inventories.map(calculateInventoryState);
  }
}

export class InventorySummaryUseCase {
  public constructor(private readonly inventoryRepository: InventoryRepository) {}

  public async execute(): Promise<InventorySummary> {
    const states = (await this.inventoryRepository.listInventories()).map(
      calculateInventoryState
    );

    return {
      totalInventories: states.length,
      totalAvailable: states.reduce((total, state) => total + state.available, 0),
      totalReserved: states.reduce((total, state) => total + state.reserved, 0),
      lowStockCount: states.filter((state) => state.status === "low_stock").length,
      outOfStockCount: states.filter((state) => state.status === "out_of_stock").length
    };
  }
}

export class OptimizeInventoryUseCase {
  public constructor(private readonly inventoryRepository: InventoryRepository) {}

  public async execute(): Promise<ReplenishmentSuggestion[]> {
    return optimizeReplenishment(await this.inventoryRepository.listInventories());
  }
}
