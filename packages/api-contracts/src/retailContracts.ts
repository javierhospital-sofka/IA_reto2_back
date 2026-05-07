import { z } from "zod";

// ── Catálogo de tipos de movimiento alineados al brief ─────────────────────
export const movimientoTipoSchema = z.union([
  z.literal("entrada"),
  z.literal("salida"),
  z.literal("ajuste"),
  z.literal("reserva"),
  z.literal("liberacion")
]);

export const movimientoEstadoSchema = z.union([
  z.literal("registrado"),
  z.literal("editado"),
  z.literal("anulado")
]);

// ── Crear / abrir inventario ───────────────────────────────────────────────
export const createRetailInventorySchema = z.object({
  storeId: z.string().trim().min(1, "storeId is required"),
  idempotencyKey: z.string().trim().min(1).max(120).optional()
});

// ── Producto operativo (alineado con dominio del brief) ────────────────────
export const retailProductInputSchema = z.object({
  productId: z.string().trim().min(1, "productId is required"),
  nombre: z.string().trim().min(1, "nombre is required"),
  categoria: z.string().trim().min(1).default("general"),
  providerId: z.string().trim().min(1).nullable().optional(),
  stockInicial: z.number().int().nonnegative().nullable().optional(),
  stockMinimo: z.number().int().nonnegative().nullable().optional(),
  stockMaximo: z.number().int().nonnegative().nullable().optional(),
  leadTimeReposicion: z.number().int().nonnegative().nullable().optional()
});

export const replaceRetailProductsSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  products: z.array(retailProductInputSchema).min(0)
});

// ── Movimientos ────────────────────────────────────────────────────────────
export const createRetailMovementSchema = z.object({
  productId: z.string().trim().min(1, "productId is required"),
  tipoMovimiento: movimientoTipoSchema,
  fechaMovimiento: z
    .string()
    .datetime({ offset: true, message: "fechaMovimiento must be ISO-8601" })
    .optional(),
  cantidad: z.number().int().positive("cantidad must be > 0"),
  origen: z.string().trim().min(1).optional(),
  destino: z.string().trim().min(1).optional(),
  expectedVersion: z.number().int().positive().optional()
});

export const patchRetailMovementSchema = z
  .object({
    tipoMovimiento: movimientoTipoSchema.optional(),
    fechaMovimiento: z.string().datetime({ offset: true }).optional(),
    cantidad: z.number().int().positive().optional(),
    origen: z.string().trim().min(1).optional(),
    destino: z.string().trim().min(1).optional(),
    estado: z.union([z.literal("anulado"), z.literal("editado")]).optional(),
    expectedVersion: z.number().int().positive("expectedVersion is required for PATCH")
  })
  .refine(
    (value) =>
      value.tipoMovimiento !== undefined ||
      value.fechaMovimiento !== undefined ||
      value.cantidad !== undefined ||
      value.origen !== undefined ||
      value.destino !== undefined ||
      value.estado !== undefined,
    { message: "At least one mutable field must be provided" }
  );

// ── Inferred types (runtime + compile-time consistency) ────────────────────
export type RetailMovimientoTipo = z.infer<typeof movimientoTipoSchema>;
export type RetailMovimientoEstado = z.infer<typeof movimientoEstadoSchema>;
export type CreateRetailInventoryInput = z.infer<typeof createRetailInventorySchema>;
export type RetailProductInput = z.infer<typeof retailProductInputSchema>;
export type ReplaceRetailProductsInput = z.infer<typeof replaceRetailProductsSchema>;
export type CreateRetailMovementInput = z.infer<typeof createRetailMovementSchema>;
export type PatchRetailMovementInput = z.infer<typeof patchRetailMovementSchema>;
