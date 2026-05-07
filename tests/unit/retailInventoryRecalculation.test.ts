/**
 * Unit tests for the pure domain recalculation function.
 *
 * Covers the brief acceptance scenarios:
 *  - low stock detection + replenishment suggestion
 *  - overstock detection
 *  - incomplete product (no stockInicial) → alert without blocking
 *  - chronological movement ordering
 *  - all five movement types
 */

import { describe, expect, it } from "vitest";
import {
  recalculateRetailInventory,
  summarizeInventory,
  type RetailMovimientoSnapshot,
  type RetailProductoBase
} from "../../services/inventory-service/src/domain/services/retailInventoryRecalculation";

const stableId = (kind: "alert" | "suggestion", productId: string, index: number): string =>
  `${kind}_${productId}_${index}`;

const product = (overrides: Partial<RetailProductoBase> = {}): RetailProductoBase => ({
  productId: "prd-1",
  nombre: "Café",
  categoria: "bebidas",
  providerId: "prov-1",
  stockInicial: 50,
  stockMinimo: 10,
  stockMaximo: 60,
  leadTimeReposicion: 3,
  ...overrides
});

const movement = (overrides: Partial<RetailMovimientoSnapshot> = {}): RetailMovimientoSnapshot => ({
  movementId: "mov-1",
  productId: "prd-1",
  tipoMovimiento: "entrada",
  fechaMovimiento: "2026-05-06T10:00:00.000Z",
  cantidad: 10,
  estado: "registrado",
  version: 1,
  ...overrides
});

describe("recalculateRetailInventory", () => {
  it("returns a single complete product with no alerts when stock is healthy", () => {
    const result = recalculateRetailInventory({
      products: [product()],
      movements: [],
      idFor: stableId
    });

    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      productId: "prd-1",
      stockDisponible: 50,
      estadoValidacion: "complete",
      alertas: []
    });
    expect(result.alerts).toEqual([]);
    expect(result.suggestions).toEqual([]);
  });

  it("flags an incomplete product when stockInicial is missing", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: null })],
      movements: [],
      idFor: stableId
    });

    expect(result.products[0]).toMatchObject({
      stockDisponible: null,
      stockProyectado: null,
      estadoValidacion: "incomplete",
      alertas: ["Producto incompleto: falta stock inicial"]
    });
    expect(result.alerts).toHaveLength(1);
    expect(result.alerts[0]?.tipo).toBe("INCOMPLETE_PRODUCT");
    expect(result.alerts[0]?.severidad).toBe("warning");
  });

  it("emits a low-stock alert and suggestion when disponible <= puntoReorden", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 5, stockMinimo: 10, stockMaximo: 60, leadTimeReposicion: 3 })],
      movements: [],
      idFor: stableId
    });

    expect(result.alerts.find((a) => a.tipo === "LOW_STOCK")).toBeDefined();
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      productId: "prd-1",
      cantidadSugerida: expect.any(Number),
      razon: "Reposicion sugerida por bajo stock."
    });
    expect(result.suggestions[0]?.cantidadSugerida).toBeGreaterThan(0);
  });

  it("emits an overstock alert when disponible > stockMaximo", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 200, stockMaximo: 60 })],
      movements: [],
      idFor: stableId
    });

    expect(result.alerts.find((a) => a.tipo === "OVERSTOCK")).toBeDefined();
    expect(result.products[0]?.alertas).toContain("Sobrestock");
  });

  it("applies movements chronologically regardless of input order", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 50 })],
      movements: [
        movement({ movementId: "m2", tipoMovimiento: "salida", cantidad: 30, fechaMovimiento: "2026-05-06T13:00:00.000Z" }),
        movement({ movementId: "m1", tipoMovimiento: "entrada", cantidad: 10, fechaMovimiento: "2026-05-06T11:00:00.000Z" })
      ],
      idFor: stableId
    });

    // 50 + 10 - 30 = 30
    expect(result.products[0]?.stockDisponible).toBe(30);
  });

  it.each([
    ["entrada" as const, 60],
    ["salida" as const, 40],
    ["ajuste" as const, 10],
    ["reserva" as const, 50],
    ["liberacion" as const, 50]
  ])("applies %s movement correctly", (tipo, expectedDisponible) => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 50 })],
      movements: [movement({ tipoMovimiento: tipo, cantidad: 10 })],
      idFor: stableId
    });

    expect(result.products[0]?.stockDisponible).toBe(expectedDisponible);
  });

  it("ignores movements with estado='anulado'", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 50 })],
      movements: [movement({ tipoMovimiento: "entrada", cantidad: 100, estado: "anulado" })],
      idFor: stableId
    });

    expect(result.products[0]?.stockDisponible).toBe(50);
  });

  it("tracks reservado independently of disponible", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 50 })],
      movements: [
        movement({ movementId: "r1", tipoMovimiento: "reserva", cantidad: 8, fechaMovimiento: "2026-05-06T11:00:00.000Z" }),
        movement({ movementId: "r2", tipoMovimiento: "liberacion", cantidad: 3, fechaMovimiento: "2026-05-06T12:00:00.000Z" })
      ],
      idFor: stableId
    });

    expect(result.products[0]?.stockDisponible).toBe(50);
    expect(result.products[0]?.stockReservado).toBe(5);
  });

  it("does not emit suggestions for products without movement when stock is healthy", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 100, stockMinimo: 10, stockMaximo: 200 })],
      movements: [],
      idFor: stableId
    });

    expect(result.suggestions).toEqual([]);
  });

  it("uses stable injected ids for alerts and suggestions (deterministic)", () => {
    const result = recalculateRetailInventory({
      products: [product({ stockInicial: 5 })],
      movements: [],
      idFor: stableId
    });

    expect(result.alerts[0]?.alertId).toBe("alert_prd-1_0");
    expect(result.suggestions[0]?.suggestionId).toBe("suggestion_prd-1_0");
  });

  it("processes multiple products without bleeding state", () => {
    const result = recalculateRetailInventory({
      products: [
        product({ productId: "p1", stockInicial: 50 }),
        product({ productId: "p2", stockInicial: null })
      ],
      movements: [movement({ productId: "p1", tipoMovimiento: "entrada", cantidad: 5 })],
      idFor: stableId
    });

    expect(result.products[0]?.stockDisponible).toBe(55);
    expect(result.products[1]?.stockDisponible).toBeNull();
    expect(result.alerts.find((a) => a.productId === "p2" && a.tipo === "INCOMPLETE_PRODUCT")).toBeDefined();
  });
});

describe("summarizeInventory", () => {
  it("sums stockDisponible across products, falling back to stockInicial", () => {
    const summary = summarizeInventory([
      // disponible
      { productId: "p1", nombre: "", categoria: "", providerId: null, stockInicial: 5, stockDisponible: 7, stockReservado: 0, stockProyectado: 4, stockMinimo: 1, stockMaximo: 10, leadTimeReposicion: 1, estadoValidacion: "complete", alertas: [] },
      // disponible null → falls back to stockInicial
      { productId: "p2", nombre: "", categoria: "", providerId: null, stockInicial: 3, stockDisponible: null, stockReservado: 0, stockProyectado: null, stockMinimo: 1, stockMaximo: 10, leadTimeReposicion: 1, estadoValidacion: "incomplete", alertas: [] },
      // both null → contributes 0
      { productId: "p3", nombre: "", categoria: "", providerId: null, stockInicial: null, stockDisponible: null, stockReservado: 0, stockProyectado: null, stockMinimo: 1, stockMaximo: 10, leadTimeReposicion: 1, estadoValidacion: "incomplete", alertas: [] }
    ]);

    expect(summary).toEqual({ stockTotal: 10, totalProductos: 3 });
  });
});
