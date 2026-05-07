import type { ProductContract } from "../../../../../packages/api-contracts/src";
import type { ProductInventoryPolicy } from "../../domain/entities/Inventory";
import type { CoreCatalogClient } from "../ports/CoreCatalogClient";
import type { InventoryRepository } from "../ports/InventoryRepository";

export type InventoryProductView = ProductContract & {
  policies: ProductInventoryPolicy[];
};

export class ListProductsUseCase {
  public constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly coreCatalogClient: CoreCatalogClient
  ) {}

  public async execute(): Promise<InventoryProductView[]> {
    const [products, policies] = await Promise.all([
      this.coreCatalogClient.listProducts(),
      this.inventoryRepository.listProductPolicies()
    ]);

    return products.map((product) => ({
      ...product,
      policies: policies.filter((policy) => policy.productId === product.id)
    }));
  }
}
