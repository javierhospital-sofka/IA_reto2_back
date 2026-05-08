/**
 * Retail Inventory HTTP controller.
 *
 * Responsibilities (in order):
 *   1. Parse + validate request payloads with Zod (single source of truth for shapes).
 *   2. Resolve the aggregate via the in-memory store with optimistic locking.
 *   3. Delegate recalculation to the pure domain function (no I/O).
 *   4. Return stable, well-shaped HTTP responses (`{ data, ... }`).
 *
 * Errors:
 *   - Zod failures bubble up to the shared `errorHandler` → 400 with details.
 *   - `notFound` / `conflict` from the store → 404 / 409 via `AppError`.
 */

import type { Request, Response } from "express";
import {
  createRetailInventorySchema,
  createRetailMovementSchema,
  patchRetailMovementSchema,
  replaceRetailProductsSchema
} from "../../../../../../packages/api-contracts/src/retailContracts";
import {
  badRequest,
  conflict,
  notFound
} from "../../../../../../packages/shared-kernel/src/errors/AppError";
import { created, ok, paginated } from "../../../../../../packages/shared-kernel/src/http/responses";
import type { IdGenerator } from "../../../../../../packages/shared-kernel/src/ids/idGenerator";
import {
  recalculateRetailInventory,
  summarizeInventory,
  type RetailMovimientoSnapshot,
  type RetailProductoBase
} from "../../../domain/services/retailInventoryRecalculation";
import type {
  RetailInventoryAggregate,
  RetailInventoryStore
} from "../../../infrastructure/repositories/RetailInventoryStore";

interface Clock {
  now(): string;
}

const realClock: Clock = { now: () => new Date().toISOString() };

const param = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const publicInventory = (inv: RetailInventoryAggregate) => ({
  inventoryId: inv.inventoryId,
  storeId: inv.storeId,
  estadoInventario: inv.estadoInventario,
  version: inv.version,
  fechaUltimaActualizacion: inv.fechaUltimaActualizacion
});

const summaryFor = (inv: RetailInventoryAggregate) => ({
  inventoryId: inv.inventoryId,
  ...summarizeInventory(inv.productSnapshots),
  totalAlertas: inv.alerts.length,
  totalSugerencias: inv.suggestions.length
});

function recalcInPlace(
  inv: RetailInventoryAggregate,
  ids: IdGenerator
): RetailInventoryAggregate {
  const result = recalculateRetailInventory({
    products: inv.productsBase,
    movements: inv.movements,
    idFor: (kind) => ids.next(kind === "alert" ? "alrt" : "sug")
  });
  return {
    ...inv,
    productSnapshots: result.products,
    alerts: result.alerts,
    suggestions: result.suggestions
  };
}

export class InventoryController {
  public constructor(
    private readonly store: RetailInventoryStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock = realClock
  ) {}

  public createInventory = async (request: Request, response: Response): Promise<Response> => {
    const body = createRetailInventorySchema.parse(request.body ?? {});
    const inventoryId = this.ids.next("inv");
    const { inventory, reused } = await this.store.createOrReuse({
      storeId: body.storeId,
      idempotencyKey: body.idempotencyKey,
      inventoryId,
      now: this.clock.now()
    });
    const payload = publicInventory(inventory);
    return reused ? ok(response, payload) : created(response, payload);
  };

  public products = async (request: Request, response: Response): Promise<Response> => {
    const inv = await this.store.getOrFail(param(request.params.inventoryId));
    return paginated(response, inv.productSnapshots, inv.productSnapshots.length);
  };

  public replaceProducts = async (request: Request, response: Response): Promise<Response> => {
    const body = replaceRetailProductsSchema.parse(request.body ?? {});
    const inventoryId = param(request.params.inventoryId);

    const productsBase: RetailProductoBase[] = body.products.map((p) => ({
      productId: p.productId,
      nombre: p.nombre,
      categoria: p.categoria ?? "general",
      providerId: p.providerId ?? null,
      stockInicial: p.stockInicial ?? null,
      stockMinimo: p.stockMinimo ?? null,
      stockMaximo: p.stockMaximo ?? null,
      leadTimeReposicion: p.leadTimeReposicion ?? null
    }));

    // Fail-fast on duplicate productIds (clarity over silent dedup).
    const ids = new Set<string>();
    for (const p of productsBase) {
      if (ids.has(p.productId)) {
        throw badRequest(`Duplicate productId: ${p.productId}`);
      }
      ids.add(p.productId);
    }

    const updated = await this.store.applyMutation(
      inventoryId,
      body.expectedVersion,
      (current) => recalcInPlace({ ...current, productsBase }, this.ids),
      this.clock.now()
    );
    return ok(response, {
      products: updated.productSnapshots,
      version: updated.version
    });
  };

  public movements = async (request: Request, response: Response): Promise<Response> => {
    const inv = await this.store.getOrFail(param(request.params.inventoryId));
    return paginated(response, inv.movements, inv.movements.length);
  };

  public createMovement = async (request: Request, response: Response): Promise<Response> => {
    const body = createRetailMovementSchema.parse(request.body ?? {});
    const inventoryId = param(request.params.inventoryId);

    const movement: RetailMovimientoSnapshot = {
      movementId: this.ids.next("mov"),
      productId: body.productId,
      tipoMovimiento: body.tipoMovimiento,
      fechaMovimiento: body.fechaMovimiento ?? this.clock.now(),
      cantidad: body.cantidad,
      origen: body.origen,
      destino: body.destino,
      estado: "registrado",
      version: 1
    };

    const updated = await this.store.applyMutation(
      inventoryId,
      body.expectedVersion,
      (current) =>
        recalcInPlace({ ...current, movements: [...current.movements, movement] }, this.ids),
      this.clock.now()
    );
    return created(response, {
      movement,
      inventoryVersion: updated.version
    });
  };

  public patchMovement = async (request: Request, response: Response): Promise<Response> => {
    const body = patchRetailMovementSchema.parse(request.body ?? {});
    const inventoryId = param(request.params.inventoryId);
    const movementId = param(request.params.movementId);

    const updated = await this.store.applyMutation(
      inventoryId,
      body.expectedVersion,
      (current) => {
        const index = current.movements.findIndex((m) => m.movementId === movementId);
        const previous = current.movements[index];
        if (index === -1 || !previous) {
          throw notFound(`Movement not found: ${movementId}`);
        }
        const next: RetailMovimientoSnapshot = {
          ...previous,
          tipoMovimiento: body.tipoMovimiento ?? previous.tipoMovimiento,
          fechaMovimiento: body.fechaMovimiento ?? previous.fechaMovimiento,
          cantidad: body.cantidad ?? previous.cantidad,
          origen: body.origen ?? previous.origen,
          destino: body.destino ?? previous.destino,
          estado: body.estado ?? "editado",
          version: previous.version + 1
        };
        const movements = [...current.movements];
        movements[index] = next;
        return recalcInPlace({ ...current, movements }, this.ids);
      },
      this.clock.now()
    );

    const movement = updated.movements.find((m) => m.movementId === movementId);
    if (!movement) {
      throw notFound(`Movement not found after patch: ${movementId}`);
    }
    return ok(response, {
      movement,
      inventoryVersion: updated.version
    });
  };

  public summary = async (request: Request, response: Response): Promise<Response> =>
    ok(response, summaryFor(await this.store.getOrFail(param(request.params.inventoryId))));

  public state = async (request: Request, response: Response): Promise<Response> => {
    const inv = await this.store.getOrFail(param(request.params.inventoryId));
    return ok(response, {
      inventory: publicInventory(inv),
      products: inv.productSnapshots,
      movements: inv.movements,
      alerts: inv.alerts,
      suggestions: inv.suggestions,
      summary: summaryFor(inv)
    });
  };

  /**
   * Dashboard agregado: lista todos los inventarios + KPIs globales +
   * actividad reciente. Pensado para la pantalla "Resumen" del frontend.
   */
  public dashboard = async (_request: Request, response: Response): Promise<Response> => {
    const inventories = await this.store.list();
    const inventoriesView = inventories.map((inv) => ({
      ...publicInventory(inv),
      productCount: inv.productSnapshots.length,
      stockTotal: inv.productSnapshots.reduce(
        (total, p) => total + (p.stockDisponible ?? p.stockInicial ?? 0),
        0
      ),
      alertCount: inv.alerts.length,
      criticalAlerts: inv.alerts.filter((a) => a.severidad === "critical").length,
      suggestionCount: inv.suggestions.length,
      movementCount: inv.movements.filter((m) => m.estado !== "anulado").length
    }));

    const totals = inventoriesView.reduce(
      (acc, inv) => {
        acc.stockTotal += inv.stockTotal;
        acc.productCount += inv.productCount;
        acc.alertCount += inv.alertCount;
        acc.criticalAlerts += inv.criticalAlerts;
        acc.suggestionCount += inv.suggestionCount;
        acc.movementCount += inv.movementCount;
        return acc;
      },
      {
        stockTotal: 0,
        productCount: 0,
        alertCount: 0,
        criticalAlerts: 0,
        suggestionCount: 0,
        movementCount: 0
      }
    );

    // Actividad reciente: últimos 25 movimientos cronológicos a través de
    // todos los inventarios (más recientes primero).
    interface RecentMovement {
      inventoryId: string;
      storeId: string;
      movementId: string;
      productId: string;
      tipoMovimiento: string;
      cantidad: number;
      fechaMovimiento: string;
      estado: string;
    }
    const recentMovements: RecentMovement[] = inventories
      .flatMap((inv) =>
        inv.movements.map((m) => ({
          inventoryId: inv.inventoryId,
          storeId: inv.storeId,
          movementId: m.movementId,
          productId: m.productId,
          tipoMovimiento: m.tipoMovimiento,
          cantidad: m.cantidad,
          fechaMovimiento: m.fechaMovimiento,
          estado: m.estado
        }))
      )
      .sort((a, b) => new Date(b.fechaMovimiento).getTime() - new Date(a.fechaMovimiento).getTime())
      .slice(0, 25);

    const topAlerts = inventories
      .flatMap((inv) =>
        inv.alerts.map((alert) => ({
          ...alert,
          inventoryId: inv.inventoryId,
          storeId: inv.storeId
        }))
      )
      .sort((a, b) => {
        const order = { critical: 0, warning: 1, info: 2 } as const;
        return (order[a.severidad] ?? 3) - (order[b.severidad] ?? 3);
      })
      .slice(0, 15);

    // ── Agregaciones para charts ─────────────────────────────────────────
    const movementsByType: Record<string, number> = {
      entrada: 0,
      salida: 0,
      ajuste: 0,
      reserva: 0,
      liberacion: 0
    };
    const alertsBySeverity: Record<string, number> = {
      critical: 0,
      warning: 0,
      info: 0
    };
    const stockByCategory = new Map<string, number>();
    // movementsByDay: últimos 30 días, formato YYYY-MM-DD → cantidad de movs
    const dayBuckets = new Map<string, number>();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(today.getDate() - 29);

    for (const inv of inventories) {
      for (const product of inv.productSnapshots) {
        const stock = product.stockDisponible ?? product.stockInicial ?? 0;
        stockByCategory.set(
          product.categoria,
          (stockByCategory.get(product.categoria) ?? 0) + stock
        );
      }
      for (const m of inv.movements) {
        if (m.estado === "anulado") continue;
        movementsByType[m.tipoMovimiento] = (movementsByType[m.tipoMovimiento] ?? 0) + 1;
        const date = new Date(m.fechaMovimiento);
        if (date >= thirtyDaysAgo) {
          const day = date.toISOString().slice(0, 10);
          dayBuckets.set(day, (dayBuckets.get(day) ?? 0) + 1);
        }
      }
      for (const a of inv.alerts) {
        alertsBySeverity[a.severidad] = (alertsBySeverity[a.severidad] ?? 0) + 1;
      }
    }

    // Densificar últimos 30 días (incluye días con cero) para que la gráfica
    // muestre la línea completa, no huecos.
    const movementsByDay: Array<{ date: string; count: number }> = [];
    for (let i = 0; i < 30; i++) {
      const date = new Date(thirtyDaysAgo);
      date.setDate(date.getDate() + i);
      const day = date.toISOString().slice(0, 10);
      movementsByDay.push({ date: day, count: dayBuckets.get(day) ?? 0 });
    }

    const stockByCategoryArray = Array.from(stockByCategory.entries())
      .map(([category, stock]) => ({ category, stock }))
      .sort((a, b) => b.stock - a.stock);

    return ok(response, {
      totals: {
        ...totals,
        inventoryCount: inventories.length
      },
      inventories: inventoriesView.sort((a, b) =>
        new Date(b.fechaUltimaActualizacion).getTime() -
        new Date(a.fechaUltimaActualizacion).getTime()
      ),
      recentMovements,
      topAlerts,
      charts: {
        movementsByType,
        alertsBySeverity,
        movementsByDay,
        stockByCategory: stockByCategoryArray,
        // Top 10 inventarios por stockTotal (para chart de barras horizontal)
        topInventoriesByStock: [...inventoriesView]
          .sort((a, b) => b.stockTotal - a.stockTotal)
          .slice(0, 10)
          .map((inv) => ({
            inventoryId: inv.inventoryId,
            storeId: inv.storeId,
            stockTotal: inv.stockTotal,
            alertCount: inv.alertCount
          }))
      }
    });
  };

  public optimize = async (request: Request, response: Response): Promise<Response> => {
    const inventoryId = param(request.params.inventoryId);
    const updated = await this.store.applyMutation(
      inventoryId,
      undefined,
      (current) => recalcInPlace({ ...current, estadoInventario: "optimized" }, this.ids),
      this.clock.now()
    );
    return ok(response, {
      inventory: publicInventory(updated),
      products: updated.productSnapshots,
      movements: updated.movements,
      alerts: updated.alerts,
      suggestions: updated.suggestions,
      summary: summaryFor(updated)
    });
  };
}
