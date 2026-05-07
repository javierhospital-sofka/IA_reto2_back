import type {
  ProductContract,
  ReplenishmentRuleContract,
  StoreContract
} from "../../../../../packages/api-contracts/src";
import type { CoreCatalogClient } from "../../application/ports/CoreCatalogClient";

const products: ProductContract[] = [
  {
    id: "prd-coffee-001",
    sku: "COF-001",
    name: "Cafe premium 500g",
    category: "abarrotes",
    unit: "bag",
    active: true
  },
  {
    id: "prd-rice-001",
    sku: "RIC-001",
    name: "Arroz blanco 1kg",
    category: "abarrotes",
    unit: "bag",
    active: true
  },
  {
    id: "prd-milk-001",
    sku: "MLK-001",
    name: "Leche entera 1L",
    category: "lacteos",
    unit: "bottle",
    active: true
  }
];

const stores: StoreContract[] = [
  {
    id: "store-bog-001",
    code: "BOG-001",
    name: "Bogota Norte",
    city: "Bogota",
    active: true
  },
  {
    id: "store-med-001",
    code: "MED-001",
    name: "Medellin Centro",
    city: "Medellin",
    active: true
  }
];

const rules: ReplenishmentRuleContract[] = [
  {
    id: "rule-coffee-bog",
    productId: "prd-coffee-001",
    storeId: "store-bog-001",
    minStock: 12,
    targetStock: 40,
    supplierId: "sup-andes-001"
  }
];

export class EmbeddedCoreCatalogClient implements CoreCatalogClient {
  public async listProducts(): Promise<ProductContract[]> {
    return [...products];
  }

  public async listStores(): Promise<StoreContract[]> {
    return [...stores];
  }

  public async findProduct(id: string): Promise<ProductContract | undefined> {
    return products.find((product) => product.id === id);
  }

  public async findStore(id: string): Promise<StoreContract | undefined> {
    return stores.find((store) => store.id === id);
  }

  public async findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRuleContract | undefined> {
    return rules.find(
      (rule) => rule.productId === productId && rule.storeId === storeId
    );
  }
}
