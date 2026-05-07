# AGENTS.md — Backend

Convención **Codex CLI / GitHub Copilot Agents / Cursor / Claude Code**: instrucciones para agentes que operan en este repo.

## Stack

- Node.js 20+ · Express 4 · TypeScript estricto (`noUncheckedIndexedAccess: true`)
- Zod (validación de DTOs en el borde HTTP)
- pg (Postgres) opcional · in-memory store por default
- Vitest + Supertest
- Monorepo con npm workspaces

## Servicios

| Servicio | Puerto | Responsabilidad |
|---|---|---|
| `inventory-service` | 3001 | 9 endpoints `/v1/inventories/*` + dashboard agregado |
| `core-retail-service` | 3002 | catálogos (504 productos / 24 tiendas / 12 proveedores) + auth |

## Arquitectura hexagonal por servicio

```
services/<service>/src/
├── domain/          # entidades + value objects + servicios PUROS
├── application/
│   ├── ports/
│   └── use-cases/
├── infrastructure/
│   ├── config/
│   ├── repositories/
│   └── http-clients/
├── interfaces/http/
│   ├── controllers/   # delgados; validan con Zod, delegan al use case
│   └── routes/
└── main/
    ├── app.ts
    ├── container.ts   # DI manual
    └── server.ts
```

**Reglas duras:**

- `domain/` y `application/` NO importan `infrastructure/` ni `interfaces/`.
- `domain/` no usa `Date.now()` ni `crypto.randomUUID()`. Inyectar `clock`, `idFor`.
- Controllers usan `<schema>.parse(req.body)` y delegan al use case.
- Mutaciones aceptan `expectedVersion`. 409 si difiere.
- Idempotencia primaria por `storeId`, secundaria por `idempotencyKey`.

## Comandos

```bash
npm install            # workspaces
npm run dev:core       # core-retail-service (3002)
npm run dev:inventory  # inventory-service (3001)
npm test               # 48 specs (unit + integration)
npm run typecheck
npm run build
```

## Endpoints obligatorios

### inventory-service

```
POST   /v1/inventories
GET    /v1/inventories                                 (dashboard)
GET    /v1/inventories/:id/products
PUT    /v1/inventories/:id/products
GET    /v1/inventories/:id/movements
POST   /v1/inventories/:id/movements
PATCH  /v1/inventories/:id/movements/:movementId
GET    /v1/inventories/:id/summary
GET    /v1/inventories/:id/state
POST   /v1/inventories/:id/optimize
POST   /v1/_demo-seed                                  (idempotente)
```

### core-retail-service

```
GET    /v1/products
GET    /v1/stores
GET    /v1/providers
GET    /v1/replenishment-rules
GET    /v1/lead-times
POST   /v1/ids
POST   /v1/auth/login
GET    /v1/auth/me
```

## Errores HTTP estándar

| Código | Causa | Body |
|---|---|---|
| 400 | Zod fail | `{ error: { code: 'BAD_REQUEST', message, details[] } }` |
| 401 | Sin Bearer / token inválido | `{ error: { code: 'UNAUTHORIZED', message } }` |
| 404 | Recurso desconocido | `{ error: { code: 'NOT_FOUND', message } }` |
| 409 | Version conflict | `{ error: { code: 'CONFLICT', message } }` |

## Definition of Done para un slice de backend

1. Spec ASSD existe y los criterios están mapeados a tests.
2. `npm run typecheck` limpio.
3. `npm test` 100% verde (unit + integration).
4. Cobertura del dominio nuevo ≥ 80%.
5. Endpoint nuevo aparece en el Postman collection.
6. README del repo actualizado si cambia env vars o contratos.
7. `../.github/docs/requirements/implementation-status.md` actualizado.

## Anti-patterns a rechazar

- `z.record(z.unknown())` en payloads críticos.
- Lógica de negocio en `controllers/`.
- `Math.random()` o `Date.now()` en `domain/`.
- UPDATE sin condicionar por `version`.
- Maps en-memoria que no sobreviven request boundary como única fuente de idempotencia.
- Console.log en producción (usar logger estructurado cuando se incorpore).

## Agentes especializados aplicables

- [`backend-developer`](../.github/agents/backend-developer.agent.md) — owner por defecto.
- [`test-engineer`](../.github/agents/test-engineer.agent.md) — para suites de tests.
- [`spec-generator`](../.github/agents/spec-generator.agent.md) — antes de codificar.
- [`orchestrator`](../.github/agents/orchestrator.agent.md) — para validar gates ASSD.

## Lecturas obligatorias antes de tocar código

- `Backend/README.md`
- `../.github/specs/retail-inventory.spec.md`
- `../.github/specs/auth-bearer-token.spec.md`
- `../.github/docs/context/project_architecture_standards.context.md`
- `../.github/docs/context/tech_stack_constraints.context.md`
