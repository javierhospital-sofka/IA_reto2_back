import { Pool } from "pg";
import type { CatalogRepository } from "../../application/ports/CatalogRepository";
import type {
  Product,
  ReplenishmentRule,
  Store,
  Supplier
} from "../../domain/entities/Catalog";

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  active: boolean;
};

type StoreRow = {
  id: string;
  code: string;
  name: string;
  city: string;
  active: boolean;
};

type SupplierRow = {
  id: string;
  name: string;
  lead_time_days: number;
  active: boolean;
};

type RuleRow = {
  id: string;
  product_id: string;
  store_id: string;
  min_stock: number;
  target_stock: number;
  supplier_id: string;
};

export class PostgresCatalogRepository implements CatalogRepository {
  public constructor(private readonly pool: Pool) {}

  public async listProducts(): Promise<Product[]> {
    const result = await this.pool.query<ProductRow>(
      "select id, sku, name, category, unit, active from catalog_products order by name"
    );
    return result.rows.map(toProduct);
  }

  public async listStores(): Promise<Store[]> {
    const result = await this.pool.query<StoreRow>(
      "select id, code, name, city, active from catalog_stores order by name"
    );
    return result.rows;
  }

  public async listSuppliers(): Promise<Supplier[]> {
    const result = await this.pool.query<SupplierRow>(
      "select id, name, lead_time_days, active from catalog_suppliers order by name"
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      leadTimeDays: row.lead_time_days,
      active: row.active
    }));
  }

  public async listReplenishmentRules(): Promise<ReplenishmentRule[]> {
    const result = await this.pool.query<RuleRow>(
      "select id, product_id, store_id, min_stock, target_stock, supplier_id from replenishment_rules order by id"
    );
    return result.rows.map(mapRule);
  }

  public async findProductById(id: string): Promise<Product | undefined> {
    const result = await this.pool.query<ProductRow>(
      "select id, sku, name, category, unit, active from catalog_products where id = $1",
      [id]
    );
    const row = result.rows[0];
    return row ? toProduct(row) : undefined;
  }

  public async findStoreById(id: string): Promise<Store | undefined> {
    const result = await this.pool.query<StoreRow>(
      "select id, code, name, city, active from catalog_stores where id = $1",
      [id]
    );
    return result.rows[0];
  }

  public async findReplenishmentRule(
    productId: string,
    storeId: string
  ): Promise<ReplenishmentRule | undefined> {
    const result = await this.pool.query<RuleRow>(
      "select id, product_id, store_id, min_stock, target_stock, supplier_id from replenishment_rules where product_id = $1 and store_id = $2",
      [productId, storeId]
    );
    const row = result.rows[0];
    return row ? mapRule(row) : undefined;
  }
}

const mapRule = (row: RuleRow): ReplenishmentRule => ({
  id: row.id,
  productId: row.product_id,
  storeId: row.store_id,
  minStock: row.min_stock,
  targetStock: row.target_stock,
  supplierId: row.supplier_id
});

const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  sku: row.sku,
  name: row.name,
  category: row.category,
  unit: row.unit,
  active: row.active,
  suggestedInitialStock: null,
  defaultProviderId: null
});
