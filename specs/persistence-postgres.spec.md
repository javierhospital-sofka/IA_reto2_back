# ASSD Spec (Backend slice): Persistencia Postgres

> Spec global de referencia: [`../../.github/specs/persistence-postgres.spec.md`](../../.github/specs/persistence-postgres.spec.md)

## Contexto

Slice backend del adaptador Postgres del agregado `RetailInventoryAggregate`. La spec global define el mapeo aggregate↔SQL y los criterios cross-stack. Aquí cubrimos la implementación TypeScript: interfaz común, adapter, selección runtime, container y tests.

## Alcance

Incluye:
- Interfaz `RetailInventoryStore` con tipo `MaybePromise<T>` para que un solo controller sirva ambos adapters.
- `InMemoryRetailInventoryStore` (default canónico).
- `PostgresRetailInventoryStore` (canónico cuando `DATABASE_URL` está definido).
- `container.ts` selecciona adapter en bootstrap, expone `storeKind` para `/health`.
- Override `INVENTORY_STORE=memory` para forzar in-memory en CI/tests.
- Marcar `@deprecated` el `PostgresInventoryRepository` legacy (tablas en inglés inexistentes en BD_Local).

No incluye:
- DDL/schema (responsabilidad de BD_Local).
- Eliminación física del legacy (en spec separada futura).

## Reglas (vista backend)

1. Controller no conoce el adapter: solo la interfaz `RetailInventoryStore`.
2. Todas las llamadas al store usan `await` (compat sync/async).
3. Optimistic locking: `UPDATE ... WHERE metadata->>'aggregate_version' = $expected RETURNING id`. Cero rows → CONFLICT.
4. Idempotencia: tabla `idempotency_keys` con `scope='inventory:create:store'` y `'inventory:create:custom'`.
5. Snapshots (`productSnapshots`, `alerts`, `suggestions`) se rederivan vía `recalculateRetailInventory()` después de cada hidratación. Se persisten para reportería externa pero no son fuente de verdad.

## Criterios de aceptación (backend slice)

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| PP-1-BE | `DATABASE_URL` definido | bootstrap | `container.storeKind === "postgres"`, log `store=postgres` |
| PP-2-BE | `DATABASE_URL` ausente | bootstrap | `container.storeKind === "memory"` |
| PP-3-BE | `INVENTORY_STORE=memory` con DATABASE_URL definido | bootstrap | `storeKind === "memory"` (override forzado) |
| PP-4-BE | Postgres disponible | `createOrReuse` 2x mismo storeId | 1er crea, 2do reusa (idempotencia primaria) |
| PP-5-BE | Aggregate version=1 | `applyMutation` con `expectedVersion=99` | `AppError CONFLICT`, sin mutación SQL |
| PP-6-BE | Aggregate version=1 | `applyMutation` con `expectedVersion=1` | version=2, `updated_at` cambia |
| PP-7-BE | `applyMutation` con productos + movimientos | `getOrFail` posterior | Aggregate hidratado: products + movements ordenados ASC + snapshots rederivados |
| PP-8-BE | Aggregate persistido | `clear()` | `size()=0`, `getOrFail` lanza `AppError NOT_FOUND` |
| PP-9-BE | Mappers puros | tests unit sin DB | `signedDelta`, `mapAlertType`, `mapSeveridad` deterministas |

## Trazabilidad (backend)

| Criterio | Implementación | Test |
|---|---|---|
| PP-1-BE..PP-3-BE | `container.ts` (factory) | `containerStoreSelection.test.ts` |
| PP-4-BE | `PostgresRetailInventoryStore.createOrReuse` + `idempotency_keys` | `postgresRetailInventoryStore.integration.test.ts` |
| PP-5-BE, PP-6-BE | `applyMutation` con UPDATE+RETURNING condicionado | misma suite (skip sin DATABASE_URL) |
| PP-7-BE | `hydrateWithClient` + `recalculateRetailInventory` | misma suite |
| PP-8-BE | `clear()` con TRUNCATE CASCADE | misma suite |
| PP-9-BE | `__postgresMappers__` + tests unit | `postgresRetailMappers.test.ts` |

## Pruebas

- `postgresRetailMappers.test.ts` — 15 specs unit puros (sin DB).
- `containerStoreSelection.test.ts` — 3 specs de selección runtime.
- `postgresRetailInventoryStore.integration.test.ts` — 5 specs `it.skip` cuando `DATABASE_URL` ausente.

## Riesgos y supuestos

- Concurrencia: Node single-thread por proceso; el `WHERE aggregate_version=$expected` actúa como mutex distribuido.
- Mapeo `storeId` → `tienda_id`: si la tienda no existe en `catalogo_tiendas`, se crea on-the-fly con datos mínimos para no bloquear el flujo demo.
- `productSnapshots` no se persiste; recalcula por hidratación.
- Legacy `PostgresInventoryRepository.ts`: marcado `@deprecated`; borrado físico fuera del scope de esta spec.
