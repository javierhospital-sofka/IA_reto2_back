/**
 * Demo seed controller.
 *
 * Crea de un golpe ~20 inventarios (uno por tienda del catálogo), registra
 * una mezcla representativa de productos completos / incompletos en cada
 * uno y empuja una serie de movimientos cronológicos para que la SPA tenga
 * volumen real desde el primer login.
 *
 * Idempotente: si ya existe un inventario para la tienda lo reutiliza y solo
 * agrega productos / movimientos faltantes (no duplica).
 */

import type { Request, Response } from "express";
import { ok } from "../../../../../../packages/shared-kernel/src/http/responses";
import type { IdGenerator } from "../../../../../../packages/shared-kernel/src/ids/idGenerator";
import { recalculateRetailInventory } from "../../../domain/services/retailInventoryRecalculation";
import type {
  RetailMovimientoSnapshot,
  RetailProductoBase
} from "../../../domain/services/retailInventoryRecalculation";
import type { RetailMovimientoTipo } from "../../../../../../packages/api-contracts/src/retailContracts";
import type { InMemoryRetailInventoryStore } from "../../../infrastructure/repositories/InMemoryRetailInventoryStore";
import type { CoreCatalogClient } from "../../../application/ports/CoreCatalogClient";

interface SeedConfig {
  storesLimit: number;
  productsPerStore: number;
  movementsPerStore: number;
  baseDate: Date;
}

const DEFAULT_CONFIG: SeedConfig = {
  storesLimit: 24,
  productsPerStore: 50,
  movementsPerStore: 12,
  baseDate: new Date("2026-04-01T08:00:00.000Z")
};

const MOVEMENT_TYPES: readonly RetailMovimientoTipo[] = [
  "entrada",
  "entrada",
  "salida",
  "salida",
  "salida",
  "ajuste",
  "reserva",
  "liberacion"
];

function mulberry32(seed: number): () => number {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export class DemoSeedController {
  public constructor(
    private readonly store: InMemoryRetailInventoryStore,
    private readonly catalog: CoreCatalogClient,
    private readonly ids: IdGenerator
  ) {}

  public seed = async (request: Request, response: Response): Promise<Response> => {
    const stats = await this.runSeed(request.body);
    return ok(response, stats);
  };

  /**
   * Ejecuta el seed sin pasar por HTTP. Idempotente. Útil para auto-poblar al
   * arrancar el servicio sin requerir un click del operador.
   */
  public runSeed = async (overrides: Partial<SeedConfig> = {}) => {
    const config = { ...DEFAULT_CONFIG, ...overrides } as SeedConfig;
    const stores = await this.catalog.listStores();
    const products = await this.catalog.listProducts();

    if (!stores.length || !products.length) {
      return {
        seededInventories: 0,
        reusedInventories: 0,
        seededProducts: 0,
        seededMovements: 0,
        warning: "core-retail-service no devolvió tiendas o productos"
      };
    }

    const stats = {
      seededInventories: 0,
      reusedInventories: 0,
      seededProducts: 0,
      seededMovements: 0
    };

    const now = new Date();
    const targetStores = stores.slice(0, config.storesLimit);

    for (let storeIndex = 0; storeIndex < targetStores.length; storeIndex++) {
      const store = targetStores[storeIndex]!;
      const seedKey = `demo-${store.id}`;

      const { inventory, reused } = this.store.createOrReuse({
        storeId: store.id,
        idempotencyKey: seedKey,
        inventoryId: this.ids.next("inv"),
        now: now.toISOString()
      });
      if (reused) stats.reusedInventories++;
      else stats.seededInventories++;

      const rng = mulberry32(20260507 + storeIndex);
      const offset = storeIndex * 11;
      const slice = sample(products, config.productsPerStore, offset);

      const productsBase: RetailProductoBase[] = slice.map((p) => ({
        productId: p.productId ?? p.id,
        nombre: p.name,
        categoria: p.category,
        providerId: p.providerId ?? null,
        // ~20% de productos quedan como incompletos (sin stockInicial) para
        // ejercitar la regla del brief.
        stockInicial: rng() < 0.2 ? null : p.stockInicial ?? Math.floor(rng() * 200) + 10,
        stockMinimo: Math.floor(rng() * 20) + 5,
        stockMaximo: Math.floor(rng() * 200) + 50,
        leadTimeReposicion: Math.floor(rng() * 6) + 2
      }));
      stats.seededProducts += productsBase.length;

      const movements: RetailMovimientoSnapshot[] = [];
      const movableProducts = productsBase.filter((p) => p.stockInicial != null);
      for (let m = 0; m < config.movementsPerStore && movableProducts.length > 0; m++) {
        const product = movableProducts[Math.floor(rng() * movableProducts.length)]!;
        const tipo = MOVEMENT_TYPES[Math.floor(rng() * MOVEMENT_TYPES.length)]!;
        const cantidad = Math.max(1, Math.floor(rng() * 18) + 1);
        const dayOffset = Math.floor(rng() * 30); // últimos 30 días
        const hourOffset = Math.floor(rng() * 24);
        const date = new Date(config.baseDate);
        date.setDate(date.getDate() + dayOffset);
        date.setHours(hourOffset, 0, 0, 0);

        movements.push({
          movementId: this.ids.next("mov"),
          productId: product.productId,
          tipoMovimiento: tipo,
          fechaMovimiento: date.toISOString(),
          cantidad,
          origen: tipo === "entrada" ? "warehouse" : "store",
          destino: tipo === "salida" ? "customer" : "store",
          estado: "registrado",
          version: 1
        });
      }
      stats.seededMovements += movements.length;

      this.store.applyMutation(
        inventory.inventoryId,
        undefined,
        (current) => {
          const recalcInput = {
            products: productsBase,
            movements: [...current.movements, ...movements],
            idFor: (kind: "alert" | "suggestion") =>
              this.ids.next(kind === "alert" ? "alrt" : "sug")
          };
          const result = recalculateRetailInventory(recalcInput);
          return {
            ...current,
            estadoInventario: "active",
            productsBase,
            movements: [...current.movements, ...movements],
            productSnapshots: result.products,
            alerts: result.alerts,
            suggestions: result.suggestions
          };
        },
        now.toISOString()
      );
    }

    return stats;
  };
}

function sample<T>(items: readonly T[], count: number, offset: number): T[] {
  if (count >= items.length) return [...items];
  const out: T[] = [];
  const step = Math.max(1, Math.floor(items.length / count));
  for (let i = 0; i < count; i++) {
    const idx = (offset + i * step) % items.length;
    out.push(items[idx] as T);
  }
  return out;
}
