import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    include: ["tests/**/*.test.ts"],
    clearMocks: true,
    mockReset: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      // Cobertura del dominio canónico retail (lo que el brief exige):
      // - Recálculo puro y store in-memory canónico del aggregate
      // - Use-cases activos del core (login, current user)
      // - Repositorios in-memory en uso
      // - Shared kernel core (auth + errors + http responses + ids)
      include: [
        "services/inventory-service/src/domain/services/**/*.ts",
        "services/inventory-service/src/infrastructure/repositories/InMemoryRetailInventoryStore.ts",
        "services/core-retail-service/src/application/use-cases/**/*.ts",
        "services/core-retail-service/src/infrastructure/repositories/InMemory*.ts",
        "packages/shared-kernel/src/auth/**/*.ts",
        "packages/shared-kernel/src/errors/**/*.ts",
        "packages/shared-kernel/src/http/**/*.ts",
        "packages/shared-kernel/src/ids/**/*.ts"
      ],
      exclude: [
        "**/*.d.ts",
        "**/*.test.ts",
        "**/openapi.ts",
        "**/index.ts",
        // Legacy del dominio anterior — no canónico, no se ejecuta en runtime.
        // Plan de borrado en .github/specs/persistence-postgres.spec.md.
        "**/services/inventory-service/src/application/**",
        "**/services/inventory-service/src/domain/entities/Inventory.ts",
        "**/services/inventory-service/src/infrastructure/repositories/InMemoryInventoryRepository.ts",
        "**/services/inventory-service/src/infrastructure/repositories/PostgresInventoryRepository.ts",
        // Postgres adapter requiere instancia real; cubierto por integration tests skipeables
        "**/services/inventory-service/src/infrastructure/repositories/PostgresRetailInventoryStore.ts",
        // Boilerplate de logging — no aporta lógica testable significativa
        "**/packages/shared-kernel/src/logging/**"
      ],
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80
      }
    }
  }
});
