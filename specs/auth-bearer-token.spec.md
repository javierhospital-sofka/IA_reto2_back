# ASSD Spec (Backend slice): Auth Bearer Token

> Spec global de referencia: [`../../.github/specs/auth-bearer-token.spec.md`](../../.github/specs/auth-bearer-token.spec.md)

## Contexto

Backend implementa la autenticación simplificada del brief: un usuario demo (`admin.retail@sofka.local`), login email/password, JWT Bearer firmado, middleware que protege `/v1/*` excepto `/v1/auth/login`.

## Alcance

Incluye:
- `core-retail-service` expone `POST /v1/auth/login` y `GET /v1/auth/me`.
- `inventory-service` aplica `createAuthMiddleware(jwtService)` a todo `/v1/*`.
- Verificación de issuer + audience + secret + expiración.
- Errores estructurados 401 (token ausente/inválido/expirado).

No incluye:
- Recovery de password, MFA, OAuth externo (fuera del brief).
- Roles finos. El rol del usuario demo es `inventory_admin`.

## Reglas (vista backend)

1. Token firmado HMAC-SHA256 con `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `expiresIn=2h`.
2. Payload contiene `id, email, role, displayName, sub, iat, exp, iss, aud`.
3. `Authorization: Bearer <token>` requerido en cualquier ruta `/v1/*` excepto `/v1/auth/login`.
4. `verify` falla → `unauthorized()` → 401.
5. Nunca loguear el token (PII/secret).

## Endpoints

| Método | Path | Auth | Cuerpo |
|---|---|---|---|
| POST | `/v1/auth/login` | — | `{ email, password }` |
| GET | `/v1/auth/me` | Bearer | — |

## Criterios de aceptación (backend slice)

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| AT-1-BE | Credenciales válidas | `POST /v1/auth/login` | 200 + `{ accessToken, tokenType: "Bearer", user }` |
| AT-2-BE | Email desconocido | `POST /v1/auth/login` | 401 UNAUTHORIZED |
| AT-3-BE | Password incorrecto | `POST /v1/auth/login` | 401 UNAUTHORIZED |
| AT-4-BE | Sin Authorization header | `GET /v1/inventories` | 401 |
| AT-5-BE | Token con audience inválido | `GET /v1/inventories` | 401 |
| AT-6-BE | Token expirado | `GET /v1/inventories` | 401 |
| AT-7-BE | Token válido | `GET /v1/auth/me` | 200 + payload del usuario |

## Trazabilidad (backend)

| Criterio | Implementación | Test |
|---|---|---|
| AT-1-BE..AT-3-BE | `LoginUseCase` + `InMemoryUserRepository` + `JwtService.sign` | `coreRetailService.test.ts` (LoginUseCase) |
| AT-4-BE..AT-6-BE | `createAuthMiddleware` + `JwtService.verify` | `authMiddleware.test.ts`, `sharedKernel.test.ts` (JwtService) |
| AT-7-BE | `GetCurrentUserUseCase` | `coreRetailService.test.ts` |

## Pruebas

- `authMiddleware.test.ts`: rechazo sin Bearer, rechazo con token inválido.
- `coreRetailService.test.ts`: 5 specs de Login + 1 de GetCurrentUser.
- `sharedKernel.test.ts` (JwtService): sign+verify round-trip, tampered token, secret mismatch.
- `inventoryEndpoints.test.ts`: smoke 401 sobre `/v1/inventories`.

## Riesgos y supuestos

- Password en texto plano en `InMemoryUserRepository` (brief permite simplificación). Si se requiere hash, usar `bcrypt` y migrar a `app_users.password_hash` (ya presente en BD_Local).
- `JWT_SECRET` por defecto débil (`local-dev-secret-change-me`). Solo apto para local.
- Sin refresh tokens — cliente debe re-login al expirar.
