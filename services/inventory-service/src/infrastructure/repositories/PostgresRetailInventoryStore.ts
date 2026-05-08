/**
 * Postgres adapter for the retail inventory aggregate.
 *
 * Maps the canonical aggregate (RetailInventoryAggregate) to the SQL schema
 * defined in `BD_Local/supabase/migrations/0001_initial_schema.sql`.
 *
 * Tables consumed:
 *   - inventarios (1 row per aggregate, metadata jsonb stores storeId + version)
 *   - inventario_productos (productsBase[])
 *   - movimientos_inventario (movements[])
 *   - alertas_inventario (alerts[])
 *   - sugerencias_reposicion (suggestions[])
 *   - idempotency_keys (createOrReuse idempotency)
 *   - catalogo_tiendas (lookup by codigo === storeId)
 *   - catalogo_productos (lookup by sku === productId)
 *
 * Idempotency:
 *   - Primary: byStoreId — `idempotency_keys.scope='inventory:create:store'`
 *   - Secondary: byKey   — `idempotency_keys.scope='inventory:create:key'`
 *
 * Optimistic locking:
 *   - aggregate_version is stored in `inventarios.metadata->>'aggregate_version'`
 *   - applyMutation enforces it via UPDATE ... WHERE metadata->>'aggregate_version' = $expected
 *   - Zero rows updated → CONFLICT (raised by the caller)
 *
 * Storage strategy for nested collections:
 *   - productsBase[], movements[], alerts[], suggestions[] are persisted in
 *     dedicated child tables. Snapshots (productSnapshots) are NOT persisted —
 *     they are rederived from productsBase + movements via
 *     `recalculateRetailInventory()` after every hydration.
 *
 * NOTE: this is the canonical adapter when DATABASE_URL is set. The legacy
 * `PostgresInventoryRepository.ts` is deprecated and slated for removal.
 */

import type { Pool, PoolClient } from "pg";
import { conflict, notFound } from "../../../../../packages/shared-kernel/src/errors/AppError";
import {
  recalculateRetailInventory,
  type RetailAlertaSnapshot,
  type RetailMovimientoSnapshot,
  type RetailProductoBase,
  type RetailSugerenciaSnapshot
} from "../../domain/services/retailInventoryRecalculation";
import type { IdGenerator } from "../../../../../packages/shared-kernel/src/ids/idGenerator";
import type {
  CreateInventoryArgs,
  CreateInventoryResult,
  RetailInventoryAggregate,
  RetailInventoryStore
} from "./RetailInventoryStore";

const SCOPE_BY_STORE = "inventory:create:store";
const SCOPE_BY_KEY = "inventory:create:custom";

/**
 * IDs opacos del dominio tienen formato `<prefix>_<uuid>` (e.g. `inv_<uuid>`,
 * `mov_<uuid>`). Las columnas SQL son `uuid` puras. Estos helpers separan la
 * identidad opaca cliente-visible del valor que aceptamos en SQL.
 */
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function toSqlUuid(opaqueId: string): string {
  const match = opaqueId.match(UUID_RE);
  if (!match) {
    throw new Error(`Invalid id (expected uuid or <prefix>_<uuid>): ${opaqueId}`);
  }
  return match[0];
}

function toOpaqueId(sqlUuid: string, prefix: string): string {
  return `${prefix}_${sqlUuid}`;
}

export interface PostgresRetailInventoryStoreOptions {
  pool: Pool;
  ids: IdGenerator;
}

export class PostgresRetailInventoryStore implements RetailInventoryStore {
  private readonly pool: Pool;
  private readonly ids: IdGenerator;

  public constructor(opts: PostgresRetailInventoryStoreOptions) {
    this.pool = opts.pool;
    this.ids = opts.ids;
  }

  public async size(): Promise<number> {
    const r = await this.pool.query<{ count: string }>(
      "select count(*)::text as count from public.inventarios"
    );
    return Number(r.rows[0]?.count ?? 0);
  }

  public async getOrFail(inventoryId: string): Promise<RetailInventoryAggregate> {
    const inv = await this.hydrate(toSqlUuid(inventoryId));
    if (!inv) {
      throw notFound(`Inventory not found: ${inventoryId}`);
    }
    return inv;
  }

  public async createOrReuse(args: CreateInventoryArgs): Promise<CreateInventoryResult> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");

      // Primary idempotency: byStoreId (response_body guarda el id opaco completo)
      const existingByStore = await this.lookupIdempotency(client, SCOPE_BY_STORE, args.storeId);
      if (existingByStore) {
        if (args.idempotencyKey) {
          await this.upsertIdempotency(client, SCOPE_BY_KEY, args.idempotencyKey, existingByStore);
        }
        await client.query("commit");
        const inv = await this.hydrateOrFail(toSqlUuid(existingByStore));
        return { inventory: inv, reused: true };
      }

      // Secondary idempotency: byIdempotencyKey
      if (args.idempotencyKey) {
        const existingByKey = await this.lookupIdempotency(client, SCOPE_BY_KEY, args.idempotencyKey);
        if (existingByKey) {
          await client.query("commit");
          const inv = await this.hydrateOrFail(toSqlUuid(existingByKey));
          return { inventory: inv, reused: true };
        }
      }

      const tiendaId = await this.resolveTiendaId(client, args.storeId);
      const sqlInventoryId = toSqlUuid(args.inventoryId);

      await client.query(
        `insert into public.inventarios
          (id, tienda_id, nombre, estado, fecha_apertura, metadata, created_at, updated_at)
         values ($1, $2, $3, 'activo', current_date, $4::jsonb, $5, $5)`,
        [
          sqlInventoryId,
          tiendaId,
          `Inventario ${args.storeId}`,
          JSON.stringify({
            store_external_id: args.storeId,
            aggregate_version: 1,
            estado_inventario: "active",
            opaque_inventory_id: args.inventoryId
          }),
          args.now
        ]
      );

      await this.upsertIdempotency(client, SCOPE_BY_STORE, args.storeId, args.inventoryId);
      if (args.idempotencyKey) {
        await this.upsertIdempotency(client, SCOPE_BY_KEY, args.idempotencyKey, args.inventoryId);
      }

      await client.query("commit");
      const inv = await this.hydrateOrFail(sqlInventoryId);
      return { inventory: inv, reused: false };
    } catch (e) {
      await client.query("rollback").catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  public async applyMutation(
    inventoryId: string,
    expectedVersion: number | undefined,
    mutate: (current: RetailInventoryAggregate) => RetailInventoryAggregate,
    now: string
  ): Promise<RetailInventoryAggregate> {
    const sqlInventoryId = toSqlUuid(inventoryId);
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const current = await this.hydrateWithClient(client, sqlInventoryId);
      if (!current) {
        throw notFound(`Inventory not found: ${inventoryId}`);
      }
      if (expectedVersion !== undefined && expectedVersion !== current.version) {
        throw conflict(
          `Version conflict for inventory ${inventoryId}: expected ${expectedVersion}, current ${current.version}`
        );
      }
      const mutated = mutate(current);
      const bumped: RetailInventoryAggregate = {
        ...mutated,
        version: current.version + 1,
        fechaUltimaActualizacion: now
      };

      // Atomic version check on the inventarios row. If a concurrent writer
      // bumped the version between hydrate and update, we get 0 rows and bail.
      const updated = await client.query(
        `update public.inventarios
            set updated_at = $1,
                metadata = metadata
                  || jsonb_build_object(
                       'aggregate_version', $2::int,
                       'estado_inventario', $3::text
                     )
          where id = $4
            and (metadata->>'aggregate_version')::int = $5
          returning id`,
        [now, bumped.version, bumped.estadoInventario, sqlInventoryId, current.version]
      );
      if (updated.rowCount === 0) {
        throw conflict(`Concurrent version mismatch for inventory ${inventoryId}`);
      }

      await this.replaceProducts(client, sqlInventoryId, bumped.productsBase);
      await this.replaceMovements(client, sqlInventoryId, bumped.movements);
      await this.replaceAlerts(client, sqlInventoryId, bumped.alerts);
      await this.replaceSuggestions(client, sqlInventoryId, bumped.suggestions);

      await client.query("commit");
      return bumped;
    } catch (e) {
      await client.query("rollback").catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  public async list(): Promise<RetailInventoryAggregate[]> {
    const r = await this.pool.query<{ id: string }>(
      "select id from public.inventarios order by updated_at desc"
    );
    const out: RetailInventoryAggregate[] = [];
    for (const row of r.rows) {
      const inv = await this.hydrate(row.id);
      if (inv) out.push(inv);
    }
    return out;
  }

  public async clear(): Promise<void> {
    // Order matters: child tables first. Respect FK cascades from BD_Local.
    await this.pool.query("truncate public.sugerencias_reposicion restart identity cascade");
    await this.pool.query("truncate public.alertas_inventario restart identity cascade");
    await this.pool.query("truncate public.movimientos_inventario restart identity cascade");
    await this.pool.query("truncate public.inventario_productos restart identity cascade");
    await this.pool.query("truncate public.inventarios restart identity cascade");
    await this.pool.query(
      "delete from public.idempotency_keys where scope in ($1, $2)",
      [SCOPE_BY_STORE, SCOPE_BY_KEY]
    );
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private async hydrate(inventoryId: string): Promise<RetailInventoryAggregate | undefined> {
    const client = await this.pool.connect();
    try {
      return await this.hydrateWithClient(client, inventoryId);
    } finally {
      client.release();
    }
  }

  private async hydrateOrFail(inventoryId: string): Promise<RetailInventoryAggregate> {
    const inv = await this.hydrate(inventoryId);
    if (!inv) throw notFound(`Inventory not found: ${inventoryId}`);
    return inv;
  }

  private async hydrateWithClient(
    client: PoolClient,
    inventoryId: string
  ): Promise<RetailInventoryAggregate | undefined> {
    const inv = await client.query<{
      id: string;
      tienda_id: string;
      updated_at: Date;
      metadata: Record<string, unknown>;
    }>(
      `select id, tienda_id, updated_at, metadata
         from public.inventarios
        where id = $1
        for update`,
      [inventoryId]
    );
    const row = inv.rows[0];
    if (!row) return undefined;

    const productsBase = await this.loadProducts(client, inventoryId);
    const movements = await this.loadMovements(client, inventoryId);

    const recalc = recalculateRetailInventory({
      products: productsBase,
      movements,
      idFor: (kind) => this.ids.next(kind === "alert" ? "alrt" : "sug")
    });

    const meta = row.metadata as {
      store_external_id?: string;
      aggregate_version?: number;
      estado_inventario?: "active" | "optimized";
      opaque_inventory_id?: string;
    };

    return {
      inventoryId: meta.opaque_inventory_id ?? toOpaqueId(row.id, "inv"),
      storeId: meta.store_external_id ?? "",
      estadoInventario: meta.estado_inventario ?? "active",
      version: meta.aggregate_version ?? 1,
      fechaUltimaActualizacion: row.updated_at.toISOString(),
      productsBase,
      movements,
      productSnapshots: recalc.products,
      alerts: recalc.alerts,
      suggestions: recalc.suggestions
    };
  }

  private async resolveTiendaId(client: PoolClient, storeId: string): Promise<string> {
    const existing = await client.query<{ id: string }>(
      "select id from public.catalogo_tiendas where lower(codigo) = lower($1) limit 1",
      [storeId]
    );
    if (existing.rows[0]) return existing.rows[0].id;

    const created = await client.query<{ id: string }>(
      `insert into public.catalogo_tiendas (codigo, nombre, ciudad, estado)
       values ($1, $2, 'Pendiente', 'preparacion')
       returning id`,
      [storeId, `Tienda ${storeId}`]
    );
    return created.rows[0]!.id;
  }

  private async lookupIdempotency(
    client: PoolClient,
    scope: string,
    key: string
  ): Promise<string | undefined> {
    const r = await client.query<{ response_body: { inventoryId?: string } | null }>(
      `select response_body
         from public.idempotency_keys
        where scope = $1 and key = $2
        limit 1`,
      [scope, key]
    );
    const body = r.rows[0]?.response_body;
    return body?.inventoryId;
  }

  private async upsertIdempotency(
    client: PoolClient,
    scope: string,
    key: string,
    inventoryId: string
  ): Promise<void> {
    await client.query(
      `insert into public.idempotency_keys (scope, key, status, response_body)
       values ($1, $2, 'completed', jsonb_build_object('inventoryId', $3::text))
       on conflict (scope, key) do update
         set status = 'completed',
             response_body = excluded.response_body,
             updated_at = now()`,
      [scope, key, inventoryId]
    );
  }

  private async loadProducts(
    client: PoolClient,
    inventoryId: string
  ): Promise<RetailProductoBase[]> {
    const r = await client.query<{
      producto_external_id: string;
      nombre: string;
      categoria: string;
      provider_id: string | null;
      stock_inicial: string | null;
      stock_minimo: string | null;
      stock_maximo: string | null;
      lead_time: string | null;
    }>(
      `select
          (metadata->>'producto_external_id') as producto_external_id,
          (metadata->>'nombre')               as nombre,
          (metadata->>'categoria')            as categoria,
          (metadata->>'provider_id')          as provider_id,
          (metadata->>'stock_inicial')        as stock_inicial,
          stock_minimo::text                  as stock_minimo,
          stock_maximo::text                  as stock_maximo,
          (metadata->>'lead_time')            as lead_time
         from public.inventario_productos
        where inventario_id = $1
        order by created_at asc`,
      [inventoryId]
    );
    return r.rows.map((row) => ({
      productId: row.producto_external_id,
      nombre: row.nombre ?? row.producto_external_id,
      categoria: row.categoria ?? "general",
      providerId: row.provider_id,
      stockInicial: row.stock_inicial != null ? Number(row.stock_inicial) : null,
      stockMinimo: row.stock_minimo != null ? Number(row.stock_minimo) : null,
      stockMaximo: row.stock_maximo != null ? Number(row.stock_maximo) : null,
      leadTimeReposicion: row.lead_time != null ? Number(row.lead_time) : null
    }));
  }

  private async replaceProducts(
    client: PoolClient,
    inventoryId: string,
    products: RetailProductoBase[]
  ): Promise<void> {
    await client.query(
      "delete from public.inventario_productos where inventario_id = $1",
      [inventoryId]
    );
    for (const p of products) {
      const productoId = await this.resolveProductoId(client, p.productId);
      await client.query(
        `insert into public.inventario_productos
           (inventario_id, producto_id, stock_actual, stock_reservado,
            stock_minimo, stock_maximo, metadata)
         values ($1, $2, 0, 0, $3, $4, $5::jsonb)`,
        [
          inventoryId,
          productoId,
          p.stockMinimo ?? 0,
          p.stockMaximo ?? null,
          JSON.stringify({
            producto_external_id: p.productId,
            nombre: p.nombre,
            categoria: p.categoria,
            provider_id: p.providerId,
            stock_inicial: p.stockInicial,
            lead_time: p.leadTimeReposicion
          })
        ]
      );
    }
  }

  private async resolveProductoId(client: PoolClient, productId: string): Promise<string> {
    const existing = await client.query<{ id: string }>(
      "select id from public.catalogo_productos where lower(sku) = lower($1) limit 1",
      [productId]
    );
    if (existing.rows[0]) return existing.rows[0].id;

    const created = await client.query<{ id: string }>(
      `insert into public.catalogo_productos (sku, nombre, estado)
       values ($1, $2, 'pendiente_datos')
       returning id`,
      [productId, productId]
    );
    return created.rows[0]!.id;
  }

  private async loadMovements(
    client: PoolClient,
    inventoryId: string
  ): Promise<RetailMovimientoSnapshot[]> {
    const r = await client.query<{
      id: string;
      producto_external_id: string;
      tipo_movimiento: string;
      occurred_at: Date;
      cantidad_delta: string;
      origen: string | null;
      destino: string | null;
      estado_aggregate: string | null;
      version_aggregate: number | null;
    }>(
      `select
          m.id,
          (m.metadata->>'producto_external_id') as producto_external_id,
          m.tipo_movimiento,
          m.occurred_at,
          m.cantidad_delta::text as cantidad_delta,
          (m.metadata->>'origen')        as origen,
          (m.metadata->>'destino')       as destino,
          (m.metadata->>'estado_aggregate') as estado_aggregate,
          ((m.metadata->>'version_aggregate')::int) as version_aggregate
         from public.movimientos_inventario m
         join public.inventario_productos ip on ip.id = m.inventario_producto_id
        where ip.inventario_id = $1
        order by m.occurred_at asc, m.id asc`,
      [inventoryId]
    );
    return r.rows.map((row) => ({
      movementId: toOpaqueId(row.id, "mov"),
      productId: row.producto_external_id,
      tipoMovimiento: mapTipoMovimientoFromSql(row.tipo_movimiento),
      fechaMovimiento: row.occurred_at.toISOString(),
      cantidad: Math.abs(Number(row.cantidad_delta)),
      origen: row.origen ?? undefined,
      destino: row.destino ?? undefined,
      estado: (row.estado_aggregate as RetailMovimientoSnapshot["estado"]) ?? "registrado",
      version: row.version_aggregate ?? 1
    }));
  }

  private async replaceMovements(
    client: PoolClient,
    inventoryId: string,
    movements: RetailMovimientoSnapshot[]
  ): Promise<void> {
    await client.query(
      `delete from public.movimientos_inventario
        where inventario_producto_id in (
          select id from public.inventario_productos where inventario_id = $1
        )`,
      [inventoryId]
    );
    for (const m of movements) {
      const ipRow = await client.query<{ id: string }>(
        `select ip.id
           from public.inventario_productos ip
           join public.catalogo_productos p on p.id = ip.producto_id
          where ip.inventario_id = $1 and lower(p.sku) = lower($2)
          limit 1`,
        [inventoryId, m.productId]
      );
      const inventarioProductoId = ipRow.rows[0]?.id;
      if (!inventarioProductoId) continue; // movement references a product not in current snapshot

      const delta = signedDelta(m);
      await client.query(
        `insert into public.movimientos_inventario
           (id, inventario_producto_id, tipo_movimiento, cantidad_delta,
            cantidad_resultante, occurred_at, metadata)
         values ($1, $2, $3, $4, 0, $5, $6::jsonb)`,
        [
          toSqlUuid(m.movementId),
          inventarioProductoId,
          mapTipoMovimientoToSql(m.tipoMovimiento),
          delta === 0 ? m.cantidad : delta,
          m.fechaMovimiento,
          JSON.stringify({
            producto_external_id: m.productId,
            origen: m.origen,
            destino: m.destino,
            estado_aggregate: m.estado,
            version_aggregate: m.version
          })
        ]
      );
    }
  }

  private async replaceAlerts(
    client: PoolClient,
    inventoryId: string,
    alerts: RetailAlertaSnapshot[]
  ): Promise<void> {
    await client.query(
      `delete from public.alertas_inventario
        where inventario_producto_id in (
          select id from public.inventario_productos where inventario_id = $1
        )`,
      [inventoryId]
    );
    for (const a of alerts) {
      const ipRow = await client.query<{ id: string }>(
        `select ip.id
           from public.inventario_productos ip
           join public.catalogo_productos p on p.id = ip.producto_id
          where ip.inventario_id = $1 and lower(p.sku) = lower($2)
          limit 1`,
        [inventoryId, a.productId]
      );
      const ipId = ipRow.rows[0]?.id;
      if (!ipId) continue;
      await client.query(
        `insert into public.alertas_inventario
           (id, inventario_producto_id, tipo_alerta, severidad, mensaje, metadata)
         values ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          toSqlUuid(a.alertId),
          ipId,
          mapAlertType(a.tipo),
          mapSeveridad(a.severidad),
          a.mensaje,
          JSON.stringify({ kind: a.tipo, producto_external_id: a.productId })
        ]
      );
    }
  }

  private async replaceSuggestions(
    client: PoolClient,
    inventoryId: string,
    suggestions: RetailSugerenciaSnapshot[]
  ): Promise<void> {
    const inv = await client.query<{ tienda_id: string }>(
      "select tienda_id from public.inventarios where id = $1",
      [inventoryId]
    );
    const tiendaId = inv.rows[0]?.tienda_id;
    if (!tiendaId) return;

    await client.query(
      `delete from public.sugerencias_reposicion
        where tienda_id = $1
          and producto_id in (
            select producto_id from public.inventario_productos where inventario_id = $2
          )`,
      [tiendaId, inventoryId]
    );
    for (const s of suggestions) {
      const productoId = await this.resolveProductoId(client, s.productId);
      const cantidad = Math.max(1, s.cantidadSugerida);
      await client.query(
        `insert into public.sugerencias_reposicion
           (id, tienda_id, producto_id, cantidad_sugerida, estado, razones, metadata)
         values ($1, $2, $3, $4, 'pendiente', $5::jsonb, $6::jsonb)`,
        [
          toSqlUuid(s.suggestionId),
          tiendaId,
          productoId,
          cantidad,
          JSON.stringify([s.razon]),
          JSON.stringify({
            producto_external_id: s.productId,
            puntoReorden: s.puntoReorden,
            loteEconomico: s.loteEconomico
          })
        ]
      );
    }
  }
}

/**
 * Mapeo dominio→SQL del tipo de movimiento. El schema BD_Local usa
 * `liberacion_reserva` en su CHECK constraint mientras el dominio usa
 * `liberacion`. El resto coincide. Mantener simétrico con `mapTipoMovimientoFromSql`.
 */
function mapTipoMovimientoToSql(tipo: RetailMovimientoSnapshot["tipoMovimiento"]): string {
  return tipo === "liberacion" ? "liberacion_reserva" : tipo;
}

function mapTipoMovimientoFromSql(tipo: string): RetailMovimientoSnapshot["tipoMovimiento"] {
  return (tipo === "liberacion_reserva" ? "liberacion" : tipo) as RetailMovimientoSnapshot["tipoMovimiento"];
}

function signedDelta(m: RetailMovimientoSnapshot): number {
  switch (m.tipoMovimiento) {
    case "entrada":
    case "liberacion":
      return Math.abs(m.cantidad);
    case "salida":
    case "reserva":
      return -Math.abs(m.cantidad);
    case "ajuste":
      return m.cantidad === 0 ? 1 : m.cantidad; // delta no puede ser 0 (CHECK constraint)
    default:
      return Math.abs(m.cantidad);
  }
}

function mapAlertType(tipo: RetailAlertaSnapshot["tipo"]): string {
  switch (tipo) {
    case "INCOMPLETE_PRODUCT":
      return "datos_incompletos";
    case "LOW_STOCK":
      return "bajo_stock";
    case "OVERSTOCK":
      return "sobrestock";
    default:
      return "datos_incompletos";
  }
}

function mapSeveridad(s: RetailAlertaSnapshot["severidad"]): string {
  switch (s) {
    case "critical":
      return "critica";
    case "warning":
      return "alta";
    case "info":
      return "media";
    default:
      return "media";
  }
}

export const __postgresMappers__ = { signedDelta, mapAlertType, mapSeveridad };
