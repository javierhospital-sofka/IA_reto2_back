# CLAUDE.md — Backend

Instrucciones para **Claude Code** dentro de este repo. Para la convención Codex / Copilot ver [`AGENTS.md`](AGENTS.md).

## Contexto

Monorepo Node.js 20 + TypeScript con dos servicios independientes:

| Servicio | Puerto | Responsabilidad |
|---|---|---|
| `inventory-service` | 3001 | 9 endpoints `/v1/inventories/*` + dashboard |
| `core-retail-service` | 3002 | catálogos + auth |

## Subagentes locales

`.claude/agents/` contiene los agentes restringidos al stack backend. Invócalos con `@nombre`:

- `@backend-dev` — implementa API/dominio (Express, Zod, Clean Architecture)
- `@backend-test` — escribe / refactoriza suites Vitest + Supertest

## Reglas duras (obligatorias)

1. **Capas**: `domain → application → infrastructure → interfaces`. `domain/` y `application/` no importan capas externas.
2. **Dominio puro**: sin `Date.now()`, sin `crypto.randomUUID()`. Inyectar `clock` y `idFor`.
3. **Validación Zod en cada controller** (`<schema>.parse(req.body)`).
4. **Versionado optimista**: cada mutación acepta `expectedVersion` y devuelve 409.
5. **Idempotencia primaria por `storeId`**, secundaria por `idempotencyKey`.
6. **Errores estructurados**: 400 (Zod), 401 (auth), 404, 409 (conflict). El `errorHandler` central traduce.

## Comandos

```bash
npm install
npm run dev:core            # core-retail-service (3002)
npm run dev:inventory       # inventory-service (3001)
npm test                    # 49 specs (unit + integration)
npm run typecheck
npm run build
```

## Antes de tocar código

1. Leer la spec global en `../.github/specs/<feature>.spec.md` (autoridad cross-stack).
2. Leer la spec slice backend en [`specs/<feature>.spec.md`](specs/) — criterios sufijados `-BE`.
3. Leer este `CLAUDE.md` y [`AGENTS.md`](AGENTS.md).
4. Identificar archivo owner: `services/<service>/src/...`.
5. Planear tests Vitest + Supertest que cubran los criterios `RI-X-BE`, `AT-X-BE`, `PP-X-BE`, `LR-X-BE`.

## Definition of Done

- ✅ `npm run typecheck` limpio.
- ✅ `npm test` 100% verde.
- ✅ Cobertura del dominio nuevo ≥ 80%.
- ✅ Postman collection actualizado (`../postman/retail-inventory.postman_collection.json`).
- ✅ README.md del repo actualizado si cambia env vars o contratos.
- ✅ `../.github/docs/requirements/implementation-status.md` actualizado.

## Anti-patterns

- `z.record(z.unknown())` en payloads críticos.
- Lógica de negocio en `controllers/`.
- UPDATE sin condicionar por `version`.
- Console.log para errores (usar logger estructurado cuando se incorpore).

## Lecturas obligatorias

- [`README.md`](README.md) — arquitectura del repo
- [`AGENTS.md`](AGENTS.md) — instrucciones agnósticas
- [`specs/README.md`](specs/README.md) — índice de specs slice backend
- [`specs/retail-inventory-api.spec.md`](specs/retail-inventory-api.spec.md) — slice backend del flujo principal
- [`specs/auth-bearer-token.spec.md`](specs/auth-bearer-token.spec.md) — slice backend de auth
- [`specs/persistence-postgres.spec.md`](specs/persistence-postgres.spec.md) — slice backend del adapter Postgres
- [`specs/local-docker-runtime.spec.md`](specs/local-docker-runtime.spec.md) — slice backend del runtime
- `../.github/specs/` — specs globales / cross-stack (autoridad)
