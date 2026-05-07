import type {
  ProductContract,
  ReplenishmentRuleContract,
  StoreContract
} from "../../../../../packages/api-contracts/src";
import { upstreamUnavailable } from "../../../../../packages/shared-kernel/src";
import type { CoreCatalogClient } from "../../application/ports/CoreCatalogClient";

type CollectionResponse<T> = {
  data: T[];
};

export class HttpCoreCatalogClient implements CoreCatalogClient {
  public constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 2000
  ) {}

  public async listProducts(): Promise<ProductContract[]> {
    return this.getCollection<ProductContract>("/v1/catalogs/products");
  }

  public async listStores(): Promise<StoreContract[]> {
    return this.getCollection<StoreContract>("/v1/catalogs/stores");
  }

  public async findProduct(id: string): Promise<ProductContract | undefined> {
    return (await this.listProducts()).find((product) => product.id === id);
  }

  public async findStore(id: string): Promise<StoreContract | undefined> {
    return (await this.getCollection<StoreContract>("/v1/catalogs/stores")).find(
      (store) => store.id === id
    );
  }

  public async findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRuleContract | undefined> {
    return (
      await this.getCollection<ReplenishmentRuleContract>(
        "/v1/catalogs/replenishment-rules"
      )
    ).find((rule) => rule.productId === productId && rule.storeId === storeId);
  }

  private async getCollection<T>(path: string): Promise<T[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        signal: controller.signal
      });
      if (!response.ok) {
        throw upstreamUnavailable(`Core retail returned HTTP ${response.status}`);
      }
      const body = (await response.json()) as CollectionResponse<T>;
      return body.data;
    } catch (error) {
      if (error instanceof Error && error.name === "AppError") {
        throw error;
      }
      throw upstreamUnavailable("Core retail service is unavailable");
    } finally {
      clearTimeout(timeout);
    }
  }
}
