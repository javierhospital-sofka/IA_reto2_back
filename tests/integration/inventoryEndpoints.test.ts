/**
 * HTTP integration tests covering the brief acceptance scenario:
 *
 *   1. Crear inventario
 *   2. Registrar productos (uno completo, uno incompleto)
 *   3. Registrar movimientos
 *   4. Ejecutar optimización
 *   5. Ver sugerencias y alertas
 *   6. Consultar estado final
 *
 * Plus error paths the brief implies:
 *   - 400 on invalid payloads (Zod)
 *   - 404 on unknown inventoryId
 *   - 409 on optimistic-lock mismatch
 *   - Idempotent POST /inventories on repeated storeId
 */

import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, beforeAll, beforeEach } from "vitest";
import { createAuthMiddleware } from "../../packages/shared-kernel/src/auth/authMiddleware";
import { createJwtService } from "../../packages/shared-kernel/src/auth/JwtService";
import { errorHandler } from "../../packages/shared-kernel/src/http/responses";
import { createIdGenerator } from "../../packages/shared-kernel/src/ids/idGenerator";
import { InMemoryRetailInventoryStore } from "../../services/inventory-service/src/infrastructure/repositories/InMemoryRetailInventoryStore";
import { InventoryController } from "../../services/inventory-service/src/interfaces/http/controllers/InventoryController";
import { createInventoryRoutes } from "../../services/inventory-service/src/interfaces/http/routes/inventoryRoutes";

const JWT_CONFIG = {
  secret: "test-secret",
  issuer: "test-issuer",
  audience: "test-audience"
};

function buildApp(): { app: express.Express; store: InMemoryRetailInventoryStore; token: string } {
  const store = new InMemoryRetailInventoryStore();
  const ids = createIdGenerator();
  const controller = new InventoryController(store, ids, { now: () => "2026-05-06T10:00:00.000Z" });
  const jwtService = createJwtService(JWT_CONFIG);

  const app = express();
  app.use(express.json());
  app.use("/v1", createAuthMiddleware(jwtService), createInventoryRoutes(controller));
  app.use(errorHandler);

  const token = jwt.sign(
    {
      id: "u-1",
      email: "ops@retail.test",
      role: "inventory_operator",
      displayName: "Ops"
    },
    JWT_CONFIG.secret,
    { issuer: JWT_CONFIG.issuer, audience: JWT_CONFIG.audience }
  );

  return { app, store, token };
}

describe("inventory HTTP endpoints", () => {
  let app: express.Express;
  let token: string;
  let auth: { Authorization: string };

  beforeAll(() => {
    const built = buildApp();
    app = built.app;
    token = built.token;
    auth = { Authorization: `Bearer ${token}` };
  });

  beforeEach(() => {
    // each test rebuilds the store
    const built = buildApp();
    app = built.app;
    token = built.token;
    auth = { Authorization: `Bearer ${token}` };
  });

  describe("POST /v1/inventories", () => {
    it("creates a new inventory (201) for a fresh storeId", async () => {
      const response = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-001" });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        storeId: "store-001",
        estadoInventario: "active",
        version: 1
      });
      expect(response.body.data.inventoryId).toMatch(/^inv_/);
    });

    it("is idempotent on the same storeId (200 with reused id)", async () => {
      const first = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-001" });
      const second = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-001" });

      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.data.inventoryId).toBe(first.body.data.inventoryId);
    });

    it("rejects an empty storeId with 400", async () => {
      const response = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "" });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
    });

    it("rejects requests without a Bearer token (401)", async () => {
      const response = await request(app).post("/v1/inventories").send({ storeId: "x" });
      expect(response.status).toBe(401);
    });
  });

  describe("acceptance scenario from the brief", () => {
    it("creates inventory, registers products (one complete, one incomplete), movements, optimizes, and exposes alerts + suggestions", async () => {
      // 1. Crear inventario
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-001" });
      expect(create.status).toBe(201);
      const inventoryId = create.body.data.inventoryId;

      // 2. Registrar productos: uno completo + uno incompleto
      const products = await request(app)
        .put(`/v1/inventories/${inventoryId}/products`)
        .set(auth)
        .send({
          expectedVersion: 1,
          products: [
            {
              productId: "prd-cafe",
              nombre: "Café",
              categoria: "bebidas",
              providerId: "prv-1",
              stockInicial: 50,
              stockMinimo: 10,
              stockMaximo: 60,
              leadTimeReposicion: 3
            },
            {
              productId: "prd-galletas",
              nombre: "Galletas",
              categoria: "snacks"
              // intencionalmente sin stockInicial → producto incompleto
            }
          ]
        });
      expect(products.status).toBe(200);
      expect(products.body.data.products).toHaveLength(2);
      expect(products.body.data.version).toBe(2);

      // 3. Registrar movimientos (entrada + salida cronológicas)
      const movement1 = await request(app)
        .post(`/v1/inventories/${inventoryId}/movements`)
        .set(auth)
        .send({
          productId: "prd-cafe",
          tipoMovimiento: "salida",
          cantidad: 45,
          fechaMovimiento: "2026-05-06T11:00:00.000Z"
        });
      expect(movement1.status).toBe(201);

      // 4. Ejecutar optimización
      const optimize = await request(app)
        .post(`/v1/inventories/${inventoryId}/optimize`)
        .set(auth)
        .send({});
      expect(optimize.status).toBe(200);
      expect(optimize.body.data.inventory.estadoInventario).toBe("optimized");

      // 5. Ver sugerencias y alertas (the cafe should be low_stock after the salida; galletas incomplete)
      const state = await request(app)
        .get(`/v1/inventories/${inventoryId}/state`)
        .set(auth);
      expect(state.status).toBe(200);

      const alertTypes = state.body.data.alerts.map((a: { tipo: string }) => a.tipo);
      expect(alertTypes).toContain("LOW_STOCK");
      expect(alertTypes).toContain("INCOMPLETE_PRODUCT");

      const lowStockSuggestion = state.body.data.suggestions.find(
        (s: { productId: string }) => s.productId === "prd-cafe"
      );
      expect(lowStockSuggestion).toBeDefined();
      expect(lowStockSuggestion.cantidadSugerida).toBeGreaterThan(0);

      // Incomplete product is visible but excluded from critical calculations
      const galletas = state.body.data.products.find(
        (p: { productId: string }) => p.productId === "prd-galletas"
      );
      expect(galletas.estadoValidacion).toBe("incomplete");
      expect(galletas.stockDisponible).toBeNull();

      // 6. Consultar estado final / summary
      const summary = await request(app)
        .get(`/v1/inventories/${inventoryId}/summary`)
        .set(auth);
      expect(summary.status).toBe(200);
      expect(summary.body.data).toMatchObject({
        inventoryId,
        totalProductos: 2,
        totalAlertas: expect.any(Number),
        totalSugerencias: expect.any(Number)
      });
    });
  });

  describe("optimistic locking", () => {
    it("returns 409 when expectedVersion does not match the current version", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-conflict" });
      const inventoryId = create.body.data.inventoryId;

      // first PUT bumps version 1 → 2
      const first = await request(app)
        .put(`/v1/inventories/${inventoryId}/products`)
        .set(auth)
        .send({ expectedVersion: 1, products: [] });
      expect(first.status).toBe(200);

      // a stale client still believes version is 1 → conflict
      const second = await request(app)
        .put(`/v1/inventories/${inventoryId}/products`)
        .set(auth)
        .send({ expectedVersion: 1, products: [] });
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe("CONFLICT");
    });
  });

  describe("error paths", () => {
    it("returns 404 when inventoryId is unknown", async () => {
      const response = await request(app)
        .get("/v1/inventories/missing/state")
        .set(auth);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    });

    it("rejects movements with cantidad = 0 (Zod 400)", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-bad" });
      const inventoryId = create.body.data.inventoryId;

      const response = await request(app)
        .post(`/v1/inventories/${inventoryId}/movements`)
        .set(auth)
        .send({ productId: "p1", tipoMovimiento: "entrada", cantidad: 0 });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
      expect(response.body.error.details).toBeDefined();
    });

    it("rejects unknown movement type with Zod 400", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-bad-type" });
      const inventoryId = create.body.data.inventoryId;

      const response = await request(app)
        .post(`/v1/inventories/${inventoryId}/movements`)
        .set(auth)
        .send({ productId: "p1", tipoMovimiento: "unknown", cantidad: 1 });

      expect(response.status).toBe(400);
    });

    it("rejects PATCH /movements without expectedVersion (400)", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-patch" });
      const inventoryId = create.body.data.inventoryId;

      const response = await request(app)
        .patch(`/v1/inventories/${inventoryId}/movements/some-id`)
        .set(auth)
        .send({ cantidad: 5 });

      expect(response.status).toBe(400);
    });
  });

  describe("PATCH /movements", () => {
    it("edits an existing movement and recalculates state", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-patch-2" });
      const inventoryId = create.body.data.inventoryId;

      // Set products so movements have something to operate on
      const productsResponse = await request(app)
        .put(`/v1/inventories/${inventoryId}/products`)
        .set(auth)
        .send({
          expectedVersion: 1,
          products: [
            { productId: "p1", nombre: "X", stockInicial: 100, stockMinimo: 10, stockMaximo: 200 }
          ]
        });
      expect(productsResponse.status).toBe(200);
      const versionAfterProducts = productsResponse.body.data.version;

      const movementResponse = await request(app)
        .post(`/v1/inventories/${inventoryId}/movements`)
        .set(auth)
        .send({
          productId: "p1",
          tipoMovimiento: "salida",
          cantidad: 10,
          expectedVersion: versionAfterProducts
        });
      expect(movementResponse.status).toBe(201);
      const movementId = movementResponse.body.data.movement.movementId;
      const versionAfterMov = movementResponse.body.data.inventoryVersion;

      const patch = await request(app)
        .patch(`/v1/inventories/${inventoryId}/movements/${movementId}`)
        .set(auth)
        .send({ cantidad: 25, expectedVersion: versionAfterMov });
      expect(patch.status).toBe(200);
      expect(patch.body.data.movement.cantidad).toBe(25);
      expect(patch.body.data.movement.estado).toBe("editado");
      expect(patch.body.data.movement.version).toBe(2);
    });

    it("returns 404 when the movementId is unknown", async () => {
      const create = await request(app)
        .post("/v1/inventories")
        .set(auth)
        .send({ storeId: "store-patch-3" });
      const inventoryId = create.body.data.inventoryId;

      const response = await request(app)
        .patch(`/v1/inventories/${inventoryId}/movements/missing`)
        .set(auth)
        .send({ cantidad: 1, expectedVersion: 1 });
      expect(response.status).toBe(404);
    });
  });
});
