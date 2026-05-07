import type {
  ProductContract,
  ReplenishmentRuleContract,
  StoreContract
} from "../../../../../packages/api-contracts/src";

export type CoreCatalogClient = {
  listProducts(): Promise<ProductContract[]>;
  listStores(): Promise<StoreContract[]>;
  findProduct(id: string): Promise<ProductContract | undefined>;
  findStore(id: string): Promise<StoreContract | undefined>;
  findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRuleContract | undefined>;
};
