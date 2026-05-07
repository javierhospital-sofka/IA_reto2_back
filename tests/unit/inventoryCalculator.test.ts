import type { Inventory, InventoryMovement } from "../../services/inventory-service/src/domain/entities/Inventory";
import {
  applyMovementToInventory,
  calculateInventoryState,
  optimizeReplenishment
} from "../../services/inventory-service/src/domain/services/inventoryCalculator";

const baseInventory: Inventory = {
  id: "inv-1",
  productId: "prd-coffee-001",
  storeId: "store-bog-001",
  available: 10,
  reserved: 2,
  minStock: 12,
  targetStock: 40,
  version: 1,
  updatedAt: "2026-05-06T12:00:00.000Z"
};

const createMovement = (
  override: Partial<InventoryMovement>
): InventoryMovement => ({
  id: "mov-1",
  inventoryId: baseInventory.id,
  productId: baseInventory.productId,
  storeId: baseInventory.storeId,
  type: "inbound",
  quantity: 5,
  status: "applied",
  reason: "test",
  createdAt: "2026-05-06T12:01:00.000Z",
  ...override
});

describe("inventory calculator", () => {
  it("should classify inventory below minimum as low stock", () => {
    const state = calculateInventoryState(baseInventory);

    expect(state).toEqual({
      inventoryId: "inv-1",
      productId: "prd-coffee-001",
      storeId: "store-bog-001",
      available: 10,
      reserved: 2,
      effectiveStock: 8,
      minStock: 12,
      targetStock: 40,
      status: "low_stock"
    });
  });

  it.each([
    ["inbound", 15],
    ["outbound", 5],
    ["reservation", 5],
    ["adjustment", 5]
  ] as const)("should apply %s movements to available stock", (type, expected) => {
    const movement = createMovement({ type, quantity: 5 });

    const updated = applyMovementToInventory(
      baseInventory,
      movement,
      "2026-05-06T12:02:00.000Z"
    );

    expect(updated.available).toBe(expected);
    expect(updated.version).toBe(2);
  });

  it("should reject movements that make stock negative", () => {
    const movement = createMovement({ type: "outbound", quantity: 11 });

    expect(() =>
      applyMovementToInventory(baseInventory, movement, "2026-05-06T12:02:00.000Z")
    ).toThrow("Inventory stock cannot become negative");
  });

  it("should suggest replenishment up to target stock", () => {
    const suggestions = optimizeReplenishment([baseInventory]);

    expect(suggestions).toEqual([
      {
        inventoryId: "inv-1",
        productId: "prd-coffee-001",
        storeId: "store-bog-001",
        suggestedQuantity: 32,
        reason: "Stock efectivo por debajo del minimo"
      }
    ]);
  });
});
