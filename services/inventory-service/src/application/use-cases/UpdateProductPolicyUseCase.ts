import type { UpdateProductPolicyRequest } from "../../../../../packages/api-contracts/src";
import { badRequest } from "../../../../../packages/shared-kernel/src";
import type { ProductInventoryPolicy } from "../../domain/entities/Inventory";
import type { CoreCatalogClient } from "../ports/CoreCatalogClient";
import type { InventoryRepository } from "../ports/InventoryRepository";

export class UpdateProductPolicyUseCase {
  public constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly coreCatalogClient: CoreCatalogClient
  ) {}

  public async execute(
    productId: string,
    input: UpdateProductPolicyRequest
  ): Promise<ProductInventoryPolicy> {
    const [product, store] = await Promise.all([
      this.coreCatalogClient.findProduct(productId),
      this.coreCatalogClient.findStore(input.storeId)
    ]);

    if (!product) {
      throw badRequest(`Unknown productId: ${productId}`);
    }
    if (!store) {
      throw badRequest(`Unknown storeId: ${input.storeId}`);
    }
    if (input.targetStock < input.minStock) {
      throw badRequest("targetStock must be greater than or equal to minStock");
    }

    return this.inventoryRepository.upsertProductPolicy({
      productId,
      storeId: input.storeId,
      minStock: input.minStock,
      targetStock: input.targetStock
    });
  }
}
