import { describe, it, expect } from "vitest";
import { LoginUseCase } from "../../services/core-retail-service/src/application/use-cases/LoginUseCase";
import { GetCurrentUserUseCase } from "../../services/core-retail-service/src/application/use-cases/GetCurrentUserUseCase";
import { InMemoryUserRepository } from "../../services/core-retail-service/src/infrastructure/repositories/InMemoryUserRepository";
import {
  CATALOG_STATS,
  InMemoryCatalogRepository
} from "../../services/core-retail-service/src/infrastructure/repositories/InMemoryCatalogRepository";
import type { JwtService, AuthenticatedUser } from "../../packages/shared-kernel/src";

const fakeJwt: JwtService = {
  sign: (u) => `signed.${u.id}`,
  verify: () => {
    throw new Error("not used here");
  }
};

const ADMIN_EMAIL = "admin.retail@sofka.local";
const ADMIN_PASSWORD = "RetailDemo2026!";

describe("LoginUseCase", () => {
  const users = new InMemoryUserRepository(ADMIN_EMAIL, ADMIN_PASSWORD);
  const sut = new LoginUseCase(users, fakeJwt);

  it("returns a Bearer token + AuthenticatedUser when credentials match", async () => {
    const result = await sut.execute(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(result.tokenType).toBe("Bearer");
    expect(result.accessToken).toBe("signed.usr-demo-admin");
    expect(result.user).toEqual({
      id: "usr-demo-admin",
      email: ADMIN_EMAIL,
      role: "inventory_admin",
      displayName: "Admin Retail"
    });
  });

  it("throws UNAUTHORIZED for unknown email", async () => {
    await expect(sut.execute("ghost@local", ADMIN_PASSWORD)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401
    });
  });

  it("throws UNAUTHORIZED for wrong password", async () => {
    await expect(sut.execute(ADMIN_EMAIL, "wrong")).rejects.toMatchObject({
      code: "UNAUTHORIZED"
    });
  });
});

describe("GetCurrentUserUseCase", () => {
  it("returns the authenticated user untouched", () => {
    const sut = new GetCurrentUserUseCase();
    const user: AuthenticatedUser = {
      id: "usr-1",
      email: "x@y.z",
      role: "viewer",
      displayName: "X"
    };
    expect(sut.execute(user)).toEqual(user);
  });
});

describe("InMemoryUserRepository", () => {
  const repo = new InMemoryUserRepository(ADMIN_EMAIL, ADMIN_PASSWORD);

  it("findByEmail returns the seeded admin", async () => {
    const found = await repo.findByEmail(ADMIN_EMAIL);
    expect(found?.id).toBe("usr-demo-admin");
    expect(found?.role).toBe("inventory_admin");
  });

  it("findByEmail returns undefined when missing", async () => {
    expect(await repo.findByEmail("nope@local")).toBeUndefined();
  });

  it("findById round-trips", async () => {
    const found = await repo.findById("usr-demo-admin");
    expect(found?.email).toBe(ADMIN_EMAIL);
  });

  it("findById returns undefined when missing", async () => {
    expect(await repo.findById("usr-ghost")).toBeUndefined();
  });
});

describe("InMemoryCatalogRepository", () => {
  const repo = new InMemoryCatalogRepository();

  it("exposes deterministic catalog volumes", () => {
    expect(CATALOG_STATS.productCount).toBeGreaterThan(0);
    expect(CATALOG_STATS.storeCount).toBeGreaterThan(0);
    expect(CATALOG_STATS.supplierCount).toBeGreaterThan(0);
    expect(CATALOG_STATS.ruleCount).toBeGreaterThan(0);
  });

  it("listProducts returns a non-empty snapshot", async () => {
    const products = await repo.listProducts();
    expect(products.length).toBe(CATALOG_STATS.productCount);
    // Defensive: returns a copy, not the internal array
    products.length = 0;
    expect((await repo.listProducts()).length).toBe(CATALOG_STATS.productCount);
  });

  it("listStores, listSuppliers, listReplenishmentRules return arrays", async () => {
    expect((await repo.listStores()).length).toBe(CATALOG_STATS.storeCount);
    expect((await repo.listSuppliers()).length).toBe(CATALOG_STATS.supplierCount);
    expect((await repo.listReplenishmentRules()).length).toBe(CATALOG_STATS.ruleCount);
  });

  it("findProductById round-trips a known product", async () => {
    const products = await repo.listProducts();
    const sample = products[0];
    expect(sample).toBeDefined();
    if (!sample) return;
    const found = await repo.findProductById(sample.id);
    expect(found?.id).toBe(sample.id);
  });

  it("findProductById returns undefined for unknown id", async () => {
    expect(await repo.findProductById("prd-does-not-exist")).toBeUndefined();
  });

  it("findStoreById round-trips", async () => {
    const stores = await repo.listStores();
    const sample = stores[0];
    if (!sample) return;
    expect((await repo.findStoreById(sample.id))?.id).toBe(sample.id);
  });

  it("findStoreById returns undefined for unknown id", async () => {
    expect(await repo.findStoreById("store-ghost")).toBeUndefined();
  });

  it("findReplenishmentRule round-trips when (productId, storeId) match", async () => {
    const rules = await repo.listReplenishmentRules();
    const sample = rules[0];
    if (!sample) return;
    const found = await repo.findReplenishmentRule(sample.productId, sample.storeId);
    expect(found?.id).toBe(sample.id);
  });

  it("findReplenishmentRule returns undefined when no match", async () => {
    expect(
      await repo.findReplenishmentRule("prd-ghost", "store-ghost")
    ).toBeUndefined();
  });
});
