import type { Inventory, InventoryMovement } from "../entities/Inventory";
import { InventoryDomainError } from "../errors/InventoryDomainError";

export type InventoryState = {
  inventoryId: string;
  productId: string;
  storeId: string;
  available: number;
  reserved: number;
  effectiveStock: number;
  minStock: number;
  targetStock: number;
  status: "healthy" | "low_stock" | "out_of_stock";
};

export type ReplenishmentSuggestion = {
  inventoryId: string;
  productId: string;
  storeId: string;
  suggestedQuantity: number;
  reason: string;
};

export const calculateInventoryState = (inventory: Inventory): InventoryState => {
  const effectiveStock = inventory.available - inventory.reserved;
  const status =
    effectiveStock <= 0
      ? "out_of_stock"
      : effectiveStock < inventory.minStock
        ? "low_stock"
        : "healthy";

  return {
    inventoryId: inventory.id,
    productId: inventory.productId,
    storeId: inventory.storeId,
    available: inventory.available,
    reserved: inventory.reserved,
    effectiveStock,
    minStock: inventory.minStock,
    targetStock: inventory.targetStock,
    status
  };
};

export const applyMovementToInventory = (
  inventory: Inventory,
  movement: InventoryMovement,
  now: string
): Inventory => {
  if (movement.status !== "applied") {
    return inventory;
  }

  const nextAvailable = calculateNextAvailable(inventory.available, movement);
  if (nextAvailable < 0) {
    throw new InventoryDomainError("Inventory stock cannot become negative");
  }

  return {
    ...inventory,
    available: nextAvailable,
    version: inventory.version + 1,
    updatedAt: now
  };
};

export const optimizeReplenishment = (
  inventories: Inventory[]
): ReplenishmentSuggestion[] =>
  inventories
    .map(calculateInventoryState)
    .filter((state) => state.status !== "healthy")
    .map((state) => ({
      inventoryId: state.inventoryId,
      productId: state.productId,
      storeId: state.storeId,
      suggestedQuantity: Math.max(state.targetStock - state.effectiveStock, 0),
      reason:
        state.status === "out_of_stock"
          ? "Stock efectivo agotado"
          : "Stock efectivo por debajo del minimo"
    }));

const calculateNextAvailable = (
  currentAvailable: number,
  movement: InventoryMovement
): number => {
  if (movement.type === "inbound") {
    return currentAvailable + movement.quantity;
  }

  if (movement.type === "outbound" || movement.type === "reservation") {
    return currentAvailable - movement.quantity;
  }

  return movement.quantity;
};
