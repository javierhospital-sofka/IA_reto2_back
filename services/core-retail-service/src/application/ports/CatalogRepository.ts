import type {
  Product,
  ReplenishmentRule,
  Store,
  Supplier
} from "../../domain/entities/Catalog";

export type CatalogRepository = {
  listProducts(): Promise<Product[]>;
  listStores(): Promise<Store[]>;
  listSuppliers(): Promise<Supplier[]>;
  listReplenishmentRules(): Promise<ReplenishmentRule[]>;
  findProductById(id: string): Promise<Product | undefined>;
  findStoreById(id: string): Promise<Store | undefined>;
  findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRule | undefined>;
};
