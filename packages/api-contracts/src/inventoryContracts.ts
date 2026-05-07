import { z } from "zod";

export const movementTypeSchema = z.union([
  z.literal("inbound"),
  z.literal("outbound"),
  z.literal("adjustment"),
  z.literal("reservation")
]);

export const movementStatusSchema = z.union([
  z.literal("pending"),
  z.literal("applied"),
  z.literal("cancelled")
]);

export const createInventorySchema = z.object({
  productId: z.string().min(1),
  storeId: z.string().min(1),
  available: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative().default(0),
  minStock: z.number().int().nonnegative(),
  targetStock: z.number().int().positive()
});

export const updateProductPolicySchema = z.object({
  storeId: z.string().min(1),
  minStock: z.number().int().nonnegative(),
  targetStock: z.number().int().positive()
});

export const createMovementSchema = z.object({
  inventoryId: z.string().min(1),
  type: movementTypeSchema,
  quantity: z.number().int().positive(),
  reason: z.string().min(1)
});

export const patchMovementSchema = z.object({
  status: movementStatusSchema
});

export type CreateInventoryRequest = z.infer<typeof createInventorySchema>;
export type UpdateProductPolicyRequest = z.infer<typeof updateProductPolicySchema>;
export type CreateMovementRequest = z.infer<typeof createMovementSchema>;
export type PatchMovementRequest = z.infer<typeof patchMovementSchema>;
export type MovementType = z.infer<typeof movementTypeSchema>;
export type MovementStatus = z.infer<typeof movementStatusSchema>;
