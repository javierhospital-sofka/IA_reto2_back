# Backend — Retail IA Center

Monorepo Node 20 + TypeScript que expone dos servicios:

| Servicio | Puerto | Responsabilidad |
|---|---|---|
| `inventory-service` | 3001 | 9 endpoints `/v1/inventories/*` (agregado principal) |
| `core-retail-service` | 3002 | 6 endpoints `/v1/{products,stores,providers,replenishment-rules,lead-times,ids}` |

Arquitectura **hexagonal por servicio**: `domain → application → infrastructure → interfaces/http`.

## Cómo correr

```bash
npm install
npm run dev:core        # core-retail-service
npm run dev:inventory   # inventory-service
npm test                # 49 specs (unit + integration)
npm run typecheck       # tsc --noEmit
npm run build           # tsc -p tsconfig.json
```

## Decisiones técnicas

### Validación con Zod en el borde HTTP
Cada controller parsea con `<schema>.parse(req.body)`. Errores se transforman a `400 BAD_REQUEST` con `error.details` por el middleware central (`packages/shared-kernel/src/http/responses.ts → errorHandler`). Sin `z.record(z.unknown())` en payloads críticos.

Schemas en [`packages/api-contracts/src/retailContracts.ts`](packages/api-contracts/src/retailContracts.ts):
- `createRetailInventorySchema`
- `replaceRetailProductsSchema`
- `createRetailMovementSchema`
- `patchRetailMovementSchema` (con refinement: al menos un campo mutable)

### Versionado optimista real
El store mantiene `version` por aggregate y mutaciones aceptan `expectedVersion`. `applyMutation` verifica antes de mutar y arroja `conflict()` si difiere → `409 CONFLICT`. Test: [`tests/integration/inventoryEndpoints.test.ts → "optimistic locking"`](tests/integration/inventoryEndpoints.test.ts).

### Idempotencia persistida
`InMemoryRetailInventoryStore` mantiene un `Map<idempotencyKey,inventoryId>` que sobrevive entre requests del proceso. Mismo `storeId` o mismo `idempotencyKey` ⇒ `200` con el mismo recurso. Test: `inMemoryRetailInventoryStore.test.ts`.

### Dominio puro testeable
[`domain/services/retailInventoryRecalculation.ts`](services/inventory-service/src/domain/services/retailInventoryRecalculation.ts) no usa `Date.now()`, ni `crypto.randomUUID()`. Recibe `idFor(kind, productId, index)` por inyección. Determinista; 16 specs lo cubren.

## Estructura

```
Backend/
├── packages/
│   ├── api-contracts/          # Zod schemas
│   │   └── src/
│   │       ├── retailContracts.ts   # ★ schemas alineados al brief
│   │       ├── inventoryContracts.ts (legacy)
│   │       └── coreContracts.ts
│   └── shared-kernel/          # transversal
│       └── src/
│           ├── auth/           # JWT + Bearer middleware
│           ├── errors/AppError.ts
│           ├── http/responses.ts (errorHandler central)
│           └── ids/idGenerator.ts
├── services/
│   ├── inventory-service/
│   │   └── src/
│   │       ├── domain/services/retailInventoryRecalculation.ts ★
│   │       ├── infrastructure/repositories/InMemoryRetailInventoryStore.ts ★
│   │       ├── interfaces/http/controllers/InventoryController.ts ★
│   │       ├── interfaces/http/routes/inventoryRoutes.ts
│   │       └── main/{app,server,container}.ts
│   └── core-retail-service/
│       └── src/...
├── tests/
│   ├── unit/
│   │   ├── retailInventoryRecalculation.test.ts ★ (16)
│   │   ├── inMemoryRetailInventoryStore.test.ts ★ (11)
│   │   ├── inventoryCalculator.test.ts (legacy, 7)
│   │   └── authMiddleware.test.ts (2)
│   └── integration/
│       └── inventoryEndpoints.test.ts ★ (12 — supertest sobre el router con store in-memory + JWT)
├── fixtures/
│   ├── inventory-state.example.json
│   ├── products.seed.json
│   └── movements.seed.json
└── db/migrations/   # SQL para Postgres opcional
```

## Variables de entorno

`Backend/.env.example` (a crear si no existe):

```env
PORT_INVENTORY=3001
PORT_CORE=3002
JWT_SECRET=local-dev-secret-change-me
JWT_ISSUER=retail-ia-center-local
JWT_AUDIENCE=retail-inventory
CORE_RETAIL_BASE_URL=http://localhost:3002
# DATABASE_URL=postgres://... (opcional; activa PostgresInventoryRepository)
```

## Endpoints — referencia rápida

### Crear inventario (idempotente)
```bash
curl -X POST http://localhost:3001/v1/inventories \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"storeId":"store-001","idempotencyKey":"web-001"}'
```

### Registrar productos (con expectedVersion)
```bash
curl -X PUT http://localhost:3001/v1/inventories/$INV/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --data @fixtures/products.seed.json
```

### Registrar movimiento
```bash
curl -X POST http://localhost:3001/v1/inventories/$INV/movements \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"productId":"prd-cafe-001","tipoMovimiento":"salida","cantidad":5,"fechaMovimiento":"2026-05-06T11:00:00Z"}'
```

Colección Postman completa en [`../postman/retail-inventory.postman_collection.json`](../postman/retail-inventory.postman_collection.json).

## Lógica de cálculo

Implementada en `domain/services/retailInventoryRecalculation.ts`. Defaults documentados:

```ts
DEFAULT_STOCK_MINIMO = 10
DEFAULT_LEAD_TIME = 3
stockMaximo ?? max(stockMinimo*3, 30)
demandaEstimada = max(1, round(stockMinimo / 3))
puntoReorden = demandaEstimada * leadTimeReposicion + stockMinimo
stockProyectado = disponible - demandaEstimada * leadTimeReposicion
```

Movimientos se procesan **cronológicamente** filtrando `estado !== 'anulado'`.

## Estrategia de pruebas

| Capa | Técnica | Archivos |
|---|---|---|
| Dominio | Vitest puro | `tests/unit/retailInventoryRecalculation.test.ts` |
| Persistencia | Vitest + AppError | `tests/unit/inMemoryRetailInventoryStore.test.ts` |
| HTTP | Supertest + JWT real | `tests/integration/inventoryEndpoints.test.ts` |

```bash
npm test                       # 49/49 specs
npx vitest run --coverage      # opcional
```

## Supuestos

- **Store in-memory canónico**: el brief permite mocks. Reiniciar el servicio borra estado.
- **Sin transacción multi-tabla**: el aggregate completo vive en una entrada del Map; cada mutación es atómica por single-thread Node.
- **Postgres opcional**: si se setea `DATABASE_URL`, el container puede activar `PostgresInventoryRepository` (legado); no es la ruta canónica del nuevo flujo.
- **JWT con secreto compartido**: los servicios usan el mismo `JWT_SECRET`; el firmado se hace en el flujo de login (no incluido en este servicio para mantener simple el alcance).
