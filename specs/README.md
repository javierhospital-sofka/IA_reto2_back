# Specs ASSD — Backend

Slices ASSD aplicados al stack Backend (Express + TS, dos servicios). La autoridad cross-stack vive en [`.github/specs/`](../../.github/specs/); estos archivos son la **vista del backend** sobre cada spec global.

## Archivos

- [`retail-inventory-api.spec.md`](retail-inventory-api.spec.md) — 9 endpoints `/v1/inventories/*`, dominio puro y store canónico
- [`auth-bearer-token.spec.md`](auth-bearer-token.spec.md) — JWT Bearer, middleware, login/me
- [`persistence-postgres.spec.md`](persistence-postgres.spec.md) — `PostgresRetailInventoryStore` + selección runtime
- [`local-docker-runtime.spec.md`](local-docker-runtime.spec.md) — servicios `inventory-service` + `core-retail-service` en compose

## Cómo trabajarlas

1. Leer la spec global correspondiente en `.github/specs/`.
2. Leer la spec local de este repo (criterios `RI-*-BE`, `AT-*-BE`, etc.).
3. Implementar respetando la trazabilidad criterio ↔ archivo ↔ test.
4. Cualquier cambio en la global debe reflejarse aquí en la misma PR (regla de owner cruzado documentada en `CLAUDE.md`).
