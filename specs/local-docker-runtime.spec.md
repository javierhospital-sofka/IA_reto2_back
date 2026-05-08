# ASSD Spec (Backend slice): Local Docker Runtime

> Spec global de referencia: [`../../.github/specs/local-docker-runtime.spec.md`](../../.github/specs/local-docker-runtime.spec.md)

## Contexto

Backend ofrece dos servicios Express + un sidecar de migraciones DB. El `docker-compose.yml` vive en este repo y orquesta también la SPA (`front-end`), Postgres, Adminer.

## Alcance

Incluye:
- Imagen Docker para `inventory-service` (`Dockerfile`).
- Imagen Docker para `core-retail-service` (mismo Dockerfile multistage o build args).
- `docker-compose.yml` con todos los servicios + healthchecks + `depends_on: condition: service_healthy`.
- Job `db-migrate` que aplica `BD_Local/supabase/migrations/0001_initial_schema.sql` y `seed.sql` antes de arrancar los servicios.
- Auto-seed de demo en `inventory-service` al startup (idempotente).
- Variables de entorno documentadas en README del repo.

No incluye:
- Despliegue cloud, K8s.
- Tests E2E que arranquen el stack (los E2E de Playwright usan vite dev server).

## Servicios y puertos

| Servicio | Puerto host | Healthcheck |
|---|---|---|
| `front-end` | 5174 | `wget -qO- http://localhost:5173` |
| `inventory-service` | 3001 | `GET /health` |
| `core-retail-service` | 3002 | `GET /health` |
| `postgres` | 5432 | `pg_isready` |
| `adminer` | 8080 | TCP 8080 |
| `db-migrate` | — | one-shot |

## Variables de entorno (backend)

| Var | Uso | Default |
|---|---|---|
| `PORT` | inventory-service | 3001 |
| `DATABASE_URL` | activa Postgres canónico (`PostgresRetailInventoryStore`) | unset (in-memory) |
| `INVENTORY_STORE` | `memory` fuerza in-memory aunque haya `DATABASE_URL` | unset |
| `CORE_RETAIL_BASE_URL` | URL del core-retail-service | `http://core-retail-service:3002` (compose) o `embedded` (tests) |
| `JWT_SECRET` | firma del JWT | `local-dev-secret-change-me` |
| `JWT_ISSUER` | iss claim | `retail-ia-center-local` |
| `JWT_AUDIENCE` | aud claim | `retail-inventory` |
| `LOG_LEVEL` | nivel Pino | `info` |
| `NODE_ENV` | toggles pino-pretty | `development` |

## Criterios de aceptación (backend slice)

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| LR-1-BE | Workspace limpio | `docker compose up -d --build` | Todos los servicios `healthy` en < 60s |
| LR-2-BE | Stack arriba | `GET http://localhost:3001/health` | 200 + `{ status: "ok", store: "postgres" \| "memory" }` |
| LR-3-BE | Stack arriba | `GET http://localhost:3002/health` | 200 |
| LR-4-BE | Stack arriba con auto-seed | `GET http://localhost:3001/v1/inventories` con Bearer | Retorna ≥ 20 inventarios demo |
| LR-5-BE | Schema migrado | `db-migrate` exit code 0 | Tablas presentes en Postgres (verificable por Adminer) |
| LR-6-BE | Compose down + up | repetir `docker compose up -d` | Idempotente (auto-seed no duplica) |

## Trazabilidad (backend)

| Criterio | Implementación | Test |
|---|---|---|
| LR-1-BE..LR-3-BE | `docker-compose.yml` + Dockerfiles + healthchecks | smoke manual |
| LR-4-BE | `DemoSeedController.runSeed` invocado al startup | `inventoryEndpoints.test.ts` (acceptance scenario) |
| LR-5-BE | `db-migrate` job con `psql -f migrations/...` | smoke manual |
| LR-6-BE | Idempotencia de `createOrReuse` + delete-then-insert en `applyMutation` | `inMemoryRetailInventoryStore.test.ts` (idempotencia) |

## Pruebas

- Smoke local manual: `docker compose up -d --build` + curl a los `/health`.
- `inventoryEndpoints.test.ts` cubre el escenario de aceptación que el auto-seed reproduce.

## Riesgos y supuestos

- Healthcheck de Postgres puede tomar 10-30s; los servicios esperan vía `depends_on: condition: service_healthy`.
- Sin `DATABASE_URL`: el inventory-service arranca con in-memory (válido por brief), pero los datos no persisten reinicios.
- El frontend en compose apunta a los servicios por nombre DNS interno; en local sin compose apunta a `localhost`.
