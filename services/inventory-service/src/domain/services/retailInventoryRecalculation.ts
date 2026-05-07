/**
 * Pure domain logic for the retail inventory aggregate aligned with the brief.
 *
 * No randomness, no I/O, no Date.now(). Deterministic and testable.
 *
 * The recalculation rebuilds product snapshots, alerts and replenishment
 * suggestions from movements applied chronologically. It never mutates input.
 */

import type {
  RetailMovimientoEstado,
  RetailMovimientoTipo
} from "../../../../../packages/api-contracts/src/retailContracts";

// ── Snapshots públicos ─────────────────────────────────────────────────────

export type ProductoEstadoValidacion = "complete" | "incomplete";
export type AlertaSeveridad = "critical" | "warning" | "info";

export interface RetailProductoSnapshot {
  productId: string;
  nombre: string;
  categoria: string;
  providerId: string | null;
  stockInicial: number | null;
  stockDisponible: number | null;
  stockReservado: number;
  stockProyectado: number | null;
  stockMinimo: number;
  stockMaximo: number;
  leadTimeReposicion: number;
  estadoValidacion: ProductoEstadoValidacion;
  alertas: string[];
}

export interface RetailMovimientoSnapshot {
  movementId: string;
  productId: string;
  tipoMovimiento: RetailMovimientoTipo;
  fechaMovimiento: string;
  cantidad: number;
  origen?: string;
  destino?: string;
  estado: RetailMovimientoEstado;
  version: number;
}

export interface RetailAlertaSnapshot {
  alertId: string;
  productId: string;
  tipo: "INCOMPLETE_PRODUCT" | "LOW_STOCK" | "OVERSTOCK";
  severidad: AlertaSeveridad;
  mensaje: string;
}

export interface RetailSugerenciaSnapshot {
  suggestionId: string;
  productId: string;
  cantidadSugerida: number;
  puntoReorden: number;
  loteEconomico: number;
  razon: string;
}

export interface RetailProductoBase {
  productId: string;
  nombre: string;
  categoria: string;
  providerId: string | null;
  stockInicial: number | null;
  stockMinimo: number | null;
  stockMaximo: number | null;
  leadTimeReposicion: number | null;
}

export interface RecalculationInput {
  products: RetailProductoBase[];
  movements: RetailMovimientoSnapshot[];
  /**
   * Function that produces stable identifiers for alerts and suggestions.
   * Injected to keep the domain pure and tests deterministic.
   */
  idFor: (kind: "alert" | "suggestion", productId: string, index: number) => string;
}

export interface RecalculationResult {
  products: RetailProductoSnapshot[];
  alerts: RetailAlertaSnapshot[];
  suggestions: RetailSugerenciaSnapshot[];
}

// ── Defaults documentados (supuestos del brief) ────────────────────────────

const DEFAULT_STOCK_MINIMO = 10;
const DEFAULT_LEAD_TIME = 3;
const DEFAULT_STOCK_MAXIMO_FACTOR = 3;
const DEFAULT_STOCK_MAXIMO_FLOOR = 30;

// ── Helpers de aplicación de movimientos ───────────────────────────────────

interface RunningStock {
  disponible: number;
  reservado: number;
}

function applyMovement(stock: RunningStock, m: RetailMovimientoSnapshot): RunningStock {
  switch (m.tipoMovimiento) {
    case "entrada":
      return { disponible: stock.disponible + m.cantidad, reservado: stock.reservado };
    case "salida":
      return { disponible: stock.disponible - m.cantidad, reservado: stock.reservado };
    case "ajuste":
      return { disponible: m.cantidad, reservado: stock.reservado };
    case "reserva":
      return { disponible: stock.disponible, reservado: stock.reservado + m.cantidad };
    case "liberacion":
      return {
        disponible: stock.disponible,
        reservado: Math.max(0, stock.reservado - m.cantidad)
      };
    default:
      return stock;
  }
}

function sortByDate(movements: RetailMovimientoSnapshot[]): RetailMovimientoSnapshot[] {
  return [...movements]
    .filter((m) => m.estado !== "anulado")
    .sort(
      (left, right) =>
        new Date(left.fechaMovimiento).getTime() - new Date(right.fechaMovimiento).getTime()
    );
}

// ── Recalculación principal ────────────────────────────────────────────────

export function recalculateRetailInventory(input: RecalculationInput): RecalculationResult {
  const sortedMovements = sortByDate(input.movements);
  const alerts: RetailAlertaSnapshot[] = [];
  const suggestions: RetailSugerenciaSnapshot[] = [];

  const products = input.products.map((product) => {
    const stockMinimo = product.stockMinimo ?? DEFAULT_STOCK_MINIMO;
    const stockMaximo =
      product.stockMaximo ??
      Math.max(stockMinimo * DEFAULT_STOCK_MAXIMO_FACTOR, DEFAULT_STOCK_MAXIMO_FLOOR);
    const leadTimeReposicion = product.leadTimeReposicion ?? DEFAULT_LEAD_TIME;
    const incomplete = product.stockInicial == null;

    const initial: RunningStock = {
      disponible: product.stockInicial ?? 0,
      reservado: 0
    };

    const final = sortedMovements
      .filter((m) => m.productId === product.productId)
      .reduce(applyMovement, initial);

    const productAlertas: string[] = [];

    // Demanda estimada simplificada (supuesto del brief: simplificar fórmulas)
    const demandaEstimada = Math.max(1, Math.round(stockMinimo / 3));
    const puntoReorden = demandaEstimada * leadTimeReposicion + stockMinimo;
    const stockProyectado = final.disponible - demandaEstimada * leadTimeReposicion;

    let alertIndex = 0;
    if (incomplete) {
      productAlertas.push("Producto incompleto: falta stock inicial");
      alerts.push({
        alertId: input.idFor("alert", product.productId, alertIndex++),
        productId: product.productId,
        tipo: "INCOMPLETE_PRODUCT",
        severidad: "warning",
        mensaje: "Producto con datos incompletos; se excluye de calculos criticos."
      });
    }

    if (!incomplete && final.disponible <= puntoReorden) {
      productAlertas.push("Bajo stock");
      alerts.push({
        alertId: input.idFor("alert", product.productId, alertIndex++),
        productId: product.productId,
        tipo: "LOW_STOCK",
        severidad: "critical",
        mensaje: "Stock disponible por debajo del punto de reorden."
      });
      suggestions.push({
        suggestionId: input.idFor("suggestion", product.productId, suggestions.length),
        productId: product.productId,
        cantidadSugerida: Math.max(stockMaximo - final.disponible, puntoReorden - final.disponible),
        puntoReorden,
        loteEconomico: Math.max(0, stockMaximo - final.disponible),
        razon: "Reposicion sugerida por bajo stock."
      });
    }

    if (!incomplete && final.disponible > stockMaximo) {
      productAlertas.push("Sobrestock");
      alerts.push({
        alertId: input.idFor("alert", product.productId, alertIndex++),
        productId: product.productId,
        tipo: "OVERSTOCK",
        severidad: "warning",
        mensaje: "Stock disponible supera el stock maximo."
      });
    }

    const snapshot: RetailProductoSnapshot = {
      productId: product.productId,
      nombre: product.nombre,
      categoria: product.categoria,
      providerId: product.providerId,
      stockInicial: product.stockInicial,
      stockDisponible: incomplete ? null : final.disponible,
      stockReservado: final.reservado,
      stockProyectado: incomplete ? null : stockProyectado,
      stockMinimo,
      stockMaximo,
      leadTimeReposicion,
      estadoValidacion: incomplete ? "incomplete" : "complete",
      alertas: productAlertas
    };

    return snapshot;
  });

  return { products, alerts, suggestions };
}

export function summarizeInventory(products: readonly RetailProductoSnapshot[]) {
  return {
    stockTotal: products.reduce(
      (total, p) => total + (p.stockDisponible ?? p.stockInicial ?? 0),
      0
    ),
    totalProductos: products.length
  };
}
