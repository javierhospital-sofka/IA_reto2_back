import type { MovementStatus, MovementType } from "../../../../../packages/api-contracts/src";

export type Inventory = {
  id: string;
  productId: string;
  storeId: string;
  available: number;
  reserved: number;
  minStock: number;
  targetStock: number;
  version: number;
  updatedAt: string;
};

export type InventoryMovement = {
  id: string;
  inventoryId: string;
  productId: string;
  storeId: string;
  type: MovementType;
  quantity: number;
  status: MovementStatus;
  reason: string;
  createdAt: string;
  appliedAt?: string;
};

export type ProductInventoryPolicy = {
  productId: string;
  storeId: string;
  minStock: number;
  targetStock: number;
};
