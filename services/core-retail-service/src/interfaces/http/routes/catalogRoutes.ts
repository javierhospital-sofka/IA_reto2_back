import { Router } from "express";
import { asyncHandler } from "../../../../../../packages/shared-kernel/src";
import type { CatalogController } from "../controllers/CatalogController";

export const createCatalogRoutes = (controller: CatalogController): Router => {
  const router = Router();

  router.get("/products", asyncHandler(controller.products));
  router.get("/stores", asyncHandler(controller.stores));
  router.get("/providers", asyncHandler(controller.suppliers));
  router.get("/replenishment-rules", asyncHandler(controller.replenishmentRules));
  router.get("/lead-times", asyncHandler(controller.leadTimes));
  router.post("/ids", asyncHandler(controller.nextId));

  router.get("/catalogs/products", asyncHandler(controller.products));
  router.get("/catalogs/stores", asyncHandler(controller.stores));
  router.get("/catalogs/suppliers", asyncHandler(controller.suppliers));
  router.get("/catalogs/replenishment-rules", asyncHandler(controller.replenishmentRules));
  router.get("/catalogs/lead-times", asyncHandler(controller.leadTimes));
  router.post("/ids/:scope", asyncHandler(controller.nextId));

  return router;
};
