/**
 * OpenAPI 3.1 spec del inventory-service.
 *
 * Generada desde los Zod schemas vía `@asteasolutions/zod-to-openapi`.
 * Disponible en runtime en:
 *   - GET  /openapi.json   ← spec JSON cruda
 *   - GET  /docs           ← Swagger UI interactiva
 *
 * Cambios en `retailContracts.ts` se reflejan automáticamente al rebuild.
 */

import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import {
  createRetailInventorySchema,
  createRetailMovementSchema,
  patchRetailMovementSchema,
  replaceRetailProductsSchema
} from "../../../../../packages/api-contracts/src/retailContracts";

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

const ErrorResponse = registry.register(
  "ErrorResponse",
  z.object({
    error: z.object({
      code: z.string().openapi({ example: "BAD_REQUEST" }),
      message: z.string().openapi({ example: "Invalid request payload" }),
      details: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional()
    })
  })
);

const InventoryResponse = registry.register(
  "Inventory",
  z.object({
    inventoryId: z.string().openapi({ example: "inv_2c1d9f3a" }),
    storeId: z.string().openapi({ example: "store-bog-001" }),
    estadoInventario: z.enum(["active", "optimized"]),
    version: z.number().int().openapi({ example: 4 }),
    fechaUltimaActualizacion: z.string().openapi({ format: "date-time" })
  })
);

const Bearer = registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT"
});

// ── Endpoints ──────────────────────────────────────────────────────────────

registry.registerPath({
  method: "post",
  path: "/v1/inventories",
  summary: "Crear o reabrir inventario por tienda (idempotente)",
  tags: ["Inventory"],
  security: [{ [Bearer.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": { schema: createRetailInventorySchema }
      }
    }
  },
  responses: {
    200: {
      description: "Inventario reusado",
      content: { "application/json": { schema: z.object({ data: InventoryResponse }) } }
    },
    201: {
      description: "Inventario creado",
      content: { "application/json": { schema: z.object({ data: InventoryResponse }) } }
    },
    400: {
      description: "Payload inválido",
      content: { "application/json": { schema: ErrorResponse } }
    },
    401: {
      description: "Sin Bearer token",
      content: { "application/json": { schema: ErrorResponse } }
    }
  }
});

registry.registerPath({
  method: "get",
  path: "/v1/inventories",
  summary: "Dashboard agregado de todos los inventarios",
  tags: ["Inventory"],
  security: [{ [Bearer.name]: [] }],
  responses: {
    200: {
      description: "Totals + inventories + recentMovements + topAlerts + charts",
      content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } }
    }
  }
});

registry.registerPath({
  method: "get",
  path: "/v1/inventories/{inventoryId}/products",
  summary: "Listar productos del inventario",
  tags: ["Inventory · Products"],
  security: [{ [Bearer.name]: [] }],
  request: { params: z.object({ inventoryId: z.string() }) },
  responses: {
    200: {
      description: "Lista de productos",
      content: { "application/json": { schema: z.object({ data: z.array(z.record(z.unknown())) }) } }
    },
    404: { description: "Inventario no encontrado", content: { "application/json": { schema: ErrorResponse } } }
  }
});

registry.registerPath({
  method: "put",
  path: "/v1/inventories/{inventoryId}/products",
  summary: "Reemplazar productos (con expectedVersion)",
  tags: ["Inventory · Products"],
  security: [{ [Bearer.name]: [] }],
  request: {
    params: z.object({ inventoryId: z.string() }),
    body: { content: { "application/json": { schema: replaceRetailProductsSchema } } }
  },
  responses: {
    200: {
      description: "Productos actualizados",
      content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } }
    },
    400: { description: "Zod fail", content: { "application/json": { schema: ErrorResponse } } },
    404: { description: "Inventario no encontrado", content: { "application/json": { schema: ErrorResponse } } },
    409: { description: "Version conflict", content: { "application/json": { schema: ErrorResponse } } }
  }
});

registry.registerPath({
  method: "get",
  path: "/v1/inventories/{inventoryId}/movements",
  summary: "Listar movimientos del inventario",
  tags: ["Inventory · Movements"],
  security: [{ [Bearer.name]: [] }],
  request: { params: z.object({ inventoryId: z.string() }) },
  responses: {
    200: {
      description: "Lista de movimientos",
      content: { "application/json": { schema: z.object({ data: z.array(z.record(z.unknown())) }) } }
    }
  }
});

registry.registerPath({
  method: "post",
  path: "/v1/inventories/{inventoryId}/movements",
  summary: "Registrar movimiento",
  tags: ["Inventory · Movements"],
  security: [{ [Bearer.name]: [] }],
  request: {
    params: z.object({ inventoryId: z.string() }),
    body: { content: { "application/json": { schema: createRetailMovementSchema } } }
  },
  responses: {
    201: { description: "Movimiento creado", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } },
    400: { description: "Zod fail", content: { "application/json": { schema: ErrorResponse } } },
    409: { description: "Version conflict", content: { "application/json": { schema: ErrorResponse } } }
  }
});

registry.registerPath({
  method: "patch",
  path: "/v1/inventories/{inventoryId}/movements/{movementId}",
  summary: "Editar movimiento (requiere expectedVersion)",
  tags: ["Inventory · Movements"],
  security: [{ [Bearer.name]: [] }],
  request: {
    params: z.object({ inventoryId: z.string(), movementId: z.string() }),
    body: { content: { "application/json": { schema: patchRetailMovementSchema } } }
  },
  responses: {
    200: { description: "Movimiento actualizado", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } },
    400: { description: "Zod fail (incluye expectedVersion ausente)", content: { "application/json": { schema: ErrorResponse } } },
    404: { description: "Movement no encontrado", content: { "application/json": { schema: ErrorResponse } } },
    409: { description: "Version conflict", content: { "application/json": { schema: ErrorResponse } } }
  }
});

registry.registerPath({
  method: "get",
  path: "/v1/inventories/{inventoryId}/summary",
  summary: "Resumen agregado del inventario",
  tags: ["Inventory"],
  security: [{ [Bearer.name]: [] }],
  request: { params: z.object({ inventoryId: z.string() }) },
  responses: {
    200: { description: "Summary", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } }
  }
});

registry.registerPath({
  method: "get",
  path: "/v1/inventories/{inventoryId}/state",
  summary: "Estado completo (productos + movimientos + alertas + sugerencias + summary)",
  tags: ["Inventory"],
  security: [{ [Bearer.name]: [] }],
  request: { params: z.object({ inventoryId: z.string() }) },
  responses: {
    200: { description: "Estado completo", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } }
  }
});

registry.registerPath({
  method: "post",
  path: "/v1/inventories/{inventoryId}/optimize",
  summary: "Ejecutar optimización (recálculo + sugerencias)",
  tags: ["Inventory"],
  security: [{ [Bearer.name]: [] }],
  request: { params: z.object({ inventoryId: z.string() }) },
  responses: {
    200: { description: "Estado optimizado", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } }
  }
});

registry.registerPath({
  method: "post",
  path: "/v1/_demo-seed",
  summary: "Sembrar datos demo (idempotente). Auto-invocado al arrancar.",
  tags: ["Inventory · Demo"],
  security: [{ [Bearer.name]: [] }],
  responses: {
    200: { description: "Stats del seed", content: { "application/json": { schema: z.object({ data: z.record(z.unknown()) }) } } }
  }
});

// ── Generador ──────────────────────────────────────────────────────────────

export function buildOpenApiSpec() {
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Retail IA — Inventory Service",
      version: "1.0.0",
      description:
        "API del inventario operativo para el reto Retail IA Center. Implementa Clean Architecture hexagonal, validación Zod, versionado optimista (expectedVersion → 409) e idempotencia primaria por storeId."
    },
    servers: [
      { url: "http://localhost:3001", description: "Local Docker compose" }
    ]
  });
}
