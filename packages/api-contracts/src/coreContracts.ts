import { z } from "zod";

export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export const productSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  unit: z.string(),
  active: z.boolean(),
  // Campos extendidos provistos por el core-retail-service en /v1/products.
  // Aliases retro-compatibles para el inventory-service y la SPA.
  productId: z.string().optional(),
  providerId: z.string().nullable().optional(),
  stockInicial: z.number().int().nonnegative().nullable().optional()
});

export const storeSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  city: z.string(),
  active: z.boolean()
});

export const supplierSchema = z.object({
  id: z.string(),
  name: z.string(),
  leadTimeDays: z.number().int().nonnegative(),
  active: z.boolean()
});

export const replenishmentRuleSchema = z.object({
  id: z.string(),
  productId: z.string(),
  storeId: z.string(),
  minStock: z.number().int().nonnegative(),
  targetStock: z.number().int().positive(),
  supplierId: z.string()
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type ProductContract = z.infer<typeof productSchema>;
export type StoreContract = z.infer<typeof storeSchema>;
export type SupplierContract = z.infer<typeof supplierSchema>;
export type ReplenishmentRuleContract = z.infer<typeof replenishmentRuleSchema>;
