import type { Request, Response } from "express";
import { created, ok, paginated } from "../../../../../../packages/shared-kernel/src";
import type { CatalogRepository } from "../../../application/ports/CatalogRepository";
import type { IdGenerator } from "../../../../../../packages/shared-kernel/src";

export class CatalogController {
  public constructor(
    private readonly catalogs: CatalogRepository,
    private readonly ids: IdGenerator
  ) {}

  public products = async (_request: Request, response: Response): Promise<Response> => {
    const items = await this.catalogs.listProducts();
    const data = items.map((product) => ({
      ...product,
      // Backwards-compatible alias used by the SPA + Postman collection.
      productId: product.id,
      providerId: product.defaultProviderId,
      stockInicial: product.suggestedInitialStock
    }));
    return paginated(response, data, data.length);
  };

  public stores = async (_request: Request, response: Response): Promise<Response> => {
    const items = await this.catalogs.listStores();
    const data = items.map((store) => ({
      ...store,
      storeId: store.id
    }));
    return paginated(response, data, data.length);
  };

  public suppliers = async (_request: Request, response: Response): Promise<Response> => {
    const items = await this.catalogs.listSuppliers();
    return paginated(response, items, items.length);
  };

  public replenishmentRules = async (
    _request: Request,
    response: Response
  ): Promise<Response> => {
    const items = await this.catalogs.listReplenishmentRules();
    return paginated(response, items, items.length);
  };

  public leadTimes = async (_request: Request, response: Response): Promise<Response> => {
    const suppliers = await this.catalogs.listSuppliers();
    return ok(
      response,
      suppliers.map((supplier) => ({
        supplierId: supplier.id,
        supplierName: supplier.name,
        leadTimeDays: supplier.leadTimeDays
      }))
    );
  };

  public nextId = async (request: Request, response: Response): Promise<Response> => {
    const scope =
      typeof request.params.scope === "string" && request.params.scope.length > 0
        ? request.params.scope
        : "retail";
    return created(response, { id: this.ids.next(scope) });
  };
}
