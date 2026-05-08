/**
 * Unit tests for the pure mapping helpers used by PostgresRetailInventoryStore.
 *
 * These don't touch a database. They cover the deterministic transformations
 * between aggregate-domain values and SQL-friendly representations.
 */

import { describe, it, expect } from "vitest";
import { __postgresMappers__ } from "../../services/inventory-service/src/infrastructure/repositories/PostgresRetailInventoryStore";
import type {
  RetailAlertaSnapshot,
  RetailMovimientoSnapshot
} from "../../services/inventory-service/src/domain/services/retailInventoryRecalculation";

const { signedDelta, mapAlertType, mapSeveridad } = __postgresMappers__;

const movement = (
  override: Partial<RetailMovimientoSnapshot>
): RetailMovimientoSnapshot => ({
  movementId: "mov-1",
  productId: "prd-1",
  tipoMovimiento: "entrada",
  fechaMovimiento: "2026-05-06T00:00:00.000Z",
  cantidad: 10,
  estado: "registrado",
  version: 1,
  ...override
});

describe("signedDelta", () => {
  it("entrada → positive delta", () => {
    expect(signedDelta(movement({ tipoMovimiento: "entrada", cantidad: 10 }))).toBe(10);
  });

  it("liberacion → positive delta (frees reserved stock)", () => {
    expect(signedDelta(movement({ tipoMovimiento: "liberacion", cantidad: 5 }))).toBe(5);
  });

  it("salida → negative delta", () => {
    expect(signedDelta(movement({ tipoMovimiento: "salida", cantidad: 3 }))).toBe(-3);
  });

  it("reserva → negative delta", () => {
    expect(signedDelta(movement({ tipoMovimiento: "reserva", cantidad: 7 }))).toBe(-7);
  });

  it("ajuste with non-zero passes through", () => {
    expect(signedDelta(movement({ tipoMovimiento: "ajuste", cantidad: 4 }))).toBe(4);
  });

  it("ajuste with zero falls back to 1 (CHECK constraint disallows 0)", () => {
    expect(signedDelta(movement({ tipoMovimiento: "ajuste", cantidad: 0 }))).toBe(1);
  });

  it("entrada with negative input is normalised to absolute positive", () => {
    expect(signedDelta(movement({ tipoMovimiento: "entrada", cantidad: -8 }))).toBe(8);
  });
});

describe("mapAlertType", () => {
  it.each([
    ["INCOMPLETE_PRODUCT", "datos_incompletos"],
    ["LOW_STOCK", "bajo_stock"],
    ["OVERSTOCK", "sobrestock"]
  ] as const)("%s → %s", (domain, sql) => {
    expect(mapAlertType(domain as RetailAlertaSnapshot["tipo"])).toBe(sql);
  });

  it("falls back to datos_incompletos for unknown types", () => {
    expect(mapAlertType("UNKNOWN" as RetailAlertaSnapshot["tipo"])).toBe(
      "datos_incompletos"
    );
  });
});

describe("mapSeveridad", () => {
  it.each([
    ["critical", "critica"],
    ["warning", "alta"],
    ["info", "media"]
  ] as const)("%s → %s", (domain, sql) => {
    expect(mapSeveridad(domain as RetailAlertaSnapshot["severidad"])).toBe(sql);
  });

  it("falls back to media for unknown severities", () => {
    expect(mapSeveridad("???" as RetailAlertaSnapshot["severidad"])).toBe("media");
  });
});
