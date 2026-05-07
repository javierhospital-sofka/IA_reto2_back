import { Router } from "express";
import { asyncHandler } from "../../../../../../packages/shared-kernel/src";
import type { InventoryController } from "../controllers/InventoryController";
import type { DemoSeedController } from "../controllers/DemoSeedController";

export const createInventoryRoutes = (
  controller: InventoryController,
  demoSeed?: DemoSeedController
): Router => {
  const router = Router();

  // Dashboard agregado (debe ir antes de :inventoryId/* para no colisionar)
  router.get("/inventories", asyncHandler(controller.dashboard));

  if (demoSeed) {
    router.post("/_demo-seed", asyncHandler(demoSeed.seed));
  }

  router.post("/inventories", asyncHandler(controller.createInventory));
  router.get("/inventories/:inventoryId/products", asyncHandler(controller.products));
  router.put("/inventories/:inventoryId/products", asyncHandler(controller.replaceProducts));
  router.get("/inventories/:inventoryId/movements", asyncHandler(controller.movements));
  router.post("/inventories/:inventoryId/movements", asyncHandler(controller.createMovement));
  router.patch(
    "/inventories/:inventoryId/movements/:movementId",
    asyncHandler(controller.patchMovement)
  );
  router.get("/inventories/:inventoryId/summary", asyncHandler(controller.summary));
  router.get("/inventories/:inventoryId/state", asyncHandler(controller.state));
  router.post("/inventories/:inventoryId/optimize", asyncHandler(controller.optimize));

  return router;
};
