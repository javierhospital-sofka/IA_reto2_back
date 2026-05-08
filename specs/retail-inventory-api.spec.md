# ASSD Spec (Backend slice): Retail Inventory API

> Spec global de referencia: [`../../.github/specs/retail-inventory.spec.md`](../../.github/specs/retail-inventory.spec.md)

## Contexto

Slice backend del agregado `RetailInventoryAggregate`: 9 endpoints HTTP, dominio puro determinista, store con idempotencia y versionado optimista. Two services in this repo:

- `inventory-service` (puerto 3001) — owner del agregado
- `core-retail-service` (puerto 3002) — catálogos + auth

## Alcance

Incluye:
- 9 endpoints `/v1/inventories/*` con validación Zod por controller.
- Recálculo cronológico puro (`retailInventoryRecalculation.ts`).
- Idempotencia primaria por `storeId`, secundaria por `idempotencyKey`.
- Optimistic locking (`expectedVersion` → 409 CONFLICT).
- Endpoints de catálogo `/v1/products`, `/v1/stores`, `/v1/providers`, `/v1/replenishment-rules`, `/v1/lead-times`, `POST /v1/ids`.
- Logging estructurado Pino + request id.
- OpenAPI 3.1 generada desde Zod (`/openapi.json` + Swagger UI en `/docs`).

No incluye:
- Persistencia distribuida o transacciones cross-service (el adaptador Postgres está cubierto por su propia spec).
- Modelos avanzados de optimización de stock (lote económico simplificado).

## Reglas (vista backend)

1. **Capas Clean Architecture**: `domain → application → infrastructure → interfaces`. `domain/` y `application/` no importan capas externas.
2. **Dominio puro**: sin `Date.now()`, sin `crypto.randomUUID()`. Inyectar `clock` y `IdGenerator`.
3. **Validación Zod por controller**: `<schema>.parse(req.body)`. Nunca `z.record(z.unknown())`.
4. **Versionado optimista**: cada mutación acepta `expectedVersion` y devuelve 409 CONFLICT.
5. **Errores estructurados**: 400 (Zod), 401 (auth), 404, 409 — traducción central por `errorHandler`.
6. **Recálculo determinista**: el dominio reordena movimientos por `fechaMovimiento` ascendente y excluye `estado='anulado'`.

## Endpoints

| Método | Path | Idempotente | expectedVersion |
|---|---|---|---|
| POST | `/v1/inventories` | ✅ por `storeId` (+`idempotencyKey`) | — |
| GET | `/v1/inventories/:id/products` | — | — |
| PUT | `/v1/inventories/:id/products` | — | opcional |
| GET | `/v1/inventories/:id/movements` | — | — |
| POST | `/v1/inventories/:id/movements` | — | opcional |
| PATCH | `/v1/inventories/:id/movements/:mid` | — | **requerido** |
| GET | `/v1/inventories/:id/summary` | — | — |
| GET | `/v1/inventories/:id/state` | — | — |
| POST | `/v1/inventories/:id/optimize` | — | — |

## Criterios de aceptación (backend slice)

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| RI-1-BE | Sin inventario para `store-001` | `POST /v1/inventories { storeId: "store-001" }` | 201 + `inventoryId` opaco |
| RI-2-BE | Existe inventario para `store-001` | `POST /v1/inventories` mismo storeId | 200 + mismo `inventoryId` |
| RI-3-BE | Inventario en `version=1` | `PUT /products` con `expectedVersion=1` | 200, version pasa a 2 |
| RI-4-BE | Inventario en `version=2` | `PUT /products` con `expectedVersion=1` | 409 CONFLICT |
| RI-5-BE | Producto sin `stockInicial` | recalcular | Alerta `INCOMPLETE_PRODUCT`, `stockDisponible=null`, NO bloquea |
| RI-6-BE | `disponible <= puntoReorden` | recalcular | Alerta `LOW_STOCK` + sugerencia con cantidad > 0 |
| RI-7-BE | `disponible > stockMaximo` | recalcular | Alerta `OVERSTOCK` |
| RI-8-BE | Movimientos no ordenados en payload | recalcular | Aplicados por `fechaMovimiento` ASC |
| RI-9-BE | Movimiento con `cantidad=0` | POST | 400 BAD_REQUEST (Zod) |
| RI-10-BE | inventoryId desconocido | GET state | 404 NOT_FOUND |
| RI-11-BE | PATCH movement sin `expectedVersion` | PATCH | 400 BAD_REQUEST |
| RI-12-BE | OpenAPI 3.1 disponible | GET `/openapi.json` | 200 + spec válida |

## Trazabilidad (backend)

| Criterio | Implementación | Test |
|---|---|---|
| RI-1-BE, RI-2-BE | `InMemoryRetailInventoryStore.createOrReuse` | `inMemoryRetailInventoryStore.test.ts` |
| RI-3-BE, RI-4-BE | `applyMutation` con check version | `inventoryEndpoints.test.ts` "optimistic locking" |
| RI-5-BE..RI-8-BE | `recalculateRetailInventory` | `retailInventoryRecalculation.test.ts` (16 specs) |
| RI-9-BE, RI-11-BE | Zod schemas en `retailContracts.ts` | `inventoryEndpoints.test.ts` "error paths" |
| RI-10-BE | `store.getOrFail` | `inventoryEndpoints.test.ts` |
| RI-12-BE | `openapi.ts` + Swagger UI | manual smoke `GET /openapi.json` |

## Pruebas

- **Unit** (`tests/unit/`): 16 + 12 + 7 + 17 + 24 + 15 + 3 + 2 = **96 specs** sin red.
- **Integration HTTP** (`tests/integration/inventoryEndpoints.test.ts`): 12 specs cubriendo escenario aceptación + 400/401/404/409 + PATCH.
- **Coverage**: threshold 80% configurado en `vitest.config.ts` (actual 97.83% lines).

## Riesgos y supuestos

- Store por defecto in-memory (brief permite mocks). Postgres canónico opcional vía `DATABASE_URL` (ver `persistence-postgres.spec.md`).
- Concurrencia: Node single-thread; versionado optimista actúa como mutex por aggregate.
- Locale: dominio en español del brief (`entrada/salida/ajuste/reserva/liberacion`).
