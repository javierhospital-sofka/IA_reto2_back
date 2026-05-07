import type { CreateInventoryRequest } from "../../../../../packages/api-contracts/src";
import { badRequest, type IdGenerator } from "../../../../../packages/shared-kernel/src";
import type { Inventory } from "../../domain/entities/Inventory";
import type { CoreCatalogClient } from "../ports/CoreCatalogClient";
import type { InventoryRepository } from "../ports/InventoryRepository";

export class CreateInventoryUseCase {
  public constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly coreCatalogClient: CoreCatalogClient,
    private readonly ids: IdGenerator
  ) {}

  public async execute(input: CreateInventoryRequest): Promise<Inventory> {
    const [product, store] = await Promise.all([
      this.coreCatalogClient.findProduct(input.productId),
      this.coreCatalogClient.findStore(input.storeId)
    ]);

    if (!product) {
      throw badRequest(`Unknown productId: ${input.productId}`);
    }
    if (!store) {
      throw badRequest(`Unknown storeId: ${input.storeId}`);
    }
    if (input.targetStock < input.minStock) {
      throw badRequest("targetStock must be greater than or equal to minStock");
    }

    const now = new Date().toISOString();
    const inventory: Inventory = {
      id: this.ids.next("inv"),
      productId: input.productId,
      storeId: input.storeId,
      available: input.available,
      reserved: input.reserved,
      minStock: input.minStock,
      targetStock: input.targetStock,
      version: 1,
      updatedAt: now
    };

    await this.inventoryRepository.upsertProductPolicy({
      productId: input.productId,
      storeId: input.storeId,
      minStock: input.minStock,
      targetStock: input.targetStock
    });

    return this.inventoryRepository.createInventory(inventory);
  }
}
