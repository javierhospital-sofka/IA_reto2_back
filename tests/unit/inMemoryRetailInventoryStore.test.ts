/**
 * Unit tests for the in-memory retail inventory store.
 *
 * Covers:
 *  - Persistent idempotency by storeId / explicit key
 *  - Optimistic locking (version mismatch → CONFLICT)
 *  - Version + fechaUltimaActualizacion bump on every mutation
 *  - notFound / clear / size helpers
 */

import { describe, expect, it, beforeEach } from "vitest";
import { InMemoryRetailInventoryStore } from "../../services/inventory-service/src/infrastructure/repositories/InMemoryRetailInventoryStore";
import { AppError } from "../../packages/shared-kernel/src/errors/AppError";

describe("InMemoryRetailInventoryStore", () => {
  let store: InMemoryRetailInventoryStore;

  beforeEach(() => {
    store = new InMemoryRetailInventoryStore();
  });

  describe("createOrReuse", () => {
    it("creates a fresh inventory when none exists for the storeId", () => {
      const result = store.createOrReuse({
        storeId: "store-001",
        inventoryId: "inv-1",
        now: "2026-05-06T10:00:00.000Z"
      });

      expect(result.reused).toBe(false);
      expect(result.inventory.inventoryId).toBe("inv-1");
      expect(result.inventory.version).toBe(1);
      expect(store.size()).toBe(1);
    });

    it("reuses the inventory when the same storeId is requested again", () => {
      store.createOrReuse({ storeId: "store-001", inventoryId: "inv-1", now: "t1" });
      const second = store.createOrReuse({ storeId: "store-001", inventoryId: "inv-OTHER", now: "t2" });

      expect(second.reused).toBe(true);
      expect(second.inventory.inventoryId).toBe("inv-1");
      expect(store.size()).toBe(1);
    });

    it("reuses by storeId even when the second caller passes a different idempotencyKey (regression: auto-seed vs sede picker)", () => {
      // Auto-seed crea con su propia llave
      store.createOrReuse({
        storeId: "store-bog-001",
        inventoryId: "inv-seeded",
        idempotencyKey: "demo-store-bog-001",
        now: "t1"
      });
      // El user clickea "Cambiar sede" → distinta llave, mismo storeId
      const second = store.createOrReuse({
        storeId: "store-bog-001",
        inventoryId: "inv-NEW-SHOULD-BE-IGNORED",
        idempotencyKey: "web-store-bog-001",
        now: "t2"
      });

      expect(second.reused).toBe(true);
      expect(second.inventory.inventoryId).toBe("inv-seeded");
      expect(store.size()).toBe(1);
    });

    it("uses idempotencyKey when provided, scoped independently of storeId", () => {
      store.createOrReuse({
        storeId: "store-001",
        inventoryId: "inv-1",
        idempotencyKey: "key-A",
        now: "t1"
      });
      const reused = store.createOrReuse({
        storeId: "store-002",
        inventoryId: "inv-OTHER",
        idempotencyKey: "key-A",
        now: "t2"
      });

      expect(reused.reused).toBe(true);
      expect(reused.inventory.inventoryId).toBe("inv-1");
    });
  });

  describe("getOrFail", () => {
    it("returns the stored aggregate when present", () => {
      const { inventory } = store.createOrReuse({ storeId: "s", inventoryId: "i", now: "t" });
      expect(store.getOrFail("i")).toBe(inventory);
    });

    it("throws a 404 AppError when the aggregate does not exist", () => {
      expect(() => store.getOrFail("missing")).toThrow(AppError);
      try {
        store.getOrFail("missing");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).statusCode).toBe(404);
        expect((error as AppError).code).toBe("NOT_FOUND");
      }
    });
  });

  describe("applyMutation", () => {
    it("bumps version and fechaUltimaActualizacion on every successful mutation", () => {
      store.createOrReuse({ storeId: "s", inventoryId: "i", now: "2026-05-06T10:00:00.000Z" });

      const updated = store.applyMutation(
        "i",
        1,
        (inv) => ({ ...inv, estadoInventario: "optimized" }),
        "2026-05-06T11:00:00.000Z"
      );

      expect(updated.version).toBe(2);
      expect(updated.fechaUltimaActualizacion).toBe("2026-05-06T11:00:00.000Z");
      expect(updated.estadoInventario).toBe("optimized");
    });

    it("throws CONFLICT when expectedVersion mismatches the current version", () => {
      store.createOrReuse({ storeId: "s", inventoryId: "i", now: "t" });

      expect(() =>
        store.applyMutation("i", 99, (inv) => inv, "t2")
      ).toThrow(AppError);

      try {
        store.applyMutation("i", 99, (inv) => inv, "t2");
      } catch (error) {
        expect((error as AppError).statusCode).toBe(409);
        expect((error as AppError).code).toBe("CONFLICT");
      }
    });

    it("ignores expectedVersion when undefined (callers that opt out)", () => {
      store.createOrReuse({ storeId: "s", inventoryId: "i", now: "t" });

      const updated = store.applyMutation("i", undefined, (inv) => inv, "t2");
      expect(updated.version).toBe(2);
    });

    it("does not mutate the previous aggregate (immutable snapshots)", () => {
      const { inventory: original } = store.createOrReuse({
        storeId: "s",
        inventoryId: "i",
        now: "t"
      });
      const originalVersion = original.version;

      store.applyMutation(
        "i",
        original.version,
        (inv) => ({ ...inv, estadoInventario: "optimized" }),
        "t2"
      );

      expect(original.version).toBe(originalVersion);
      expect(original.estadoInventario).toBe("active");
    });

    it("propagates errors thrown inside the mutation callback", () => {
      store.createOrReuse({ storeId: "s", inventoryId: "i", now: "t" });

      expect(() =>
        store.applyMutation(
          "i",
          1,
          () => {
            throw new Error("boom");
          },
          "t2"
        )
      ).toThrow("boom");
    });
  });

  describe("clear", () => {
    it("removes all inventories and idempotency mappings", () => {
      store.createOrReuse({ storeId: "s", inventoryId: "i", now: "t" });
      expect(store.size()).toBe(1);

      store.clear();
      expect(store.size()).toBe(0);

      // After clear, the same storeId starts fresh.
      const fresh = store.createOrReuse({ storeId: "s", inventoryId: "i2", now: "t2" });
      expect(fresh.reused).toBe(false);
      expect(fresh.inventory.inventoryId).toBe("i2");
    });
  });
});
