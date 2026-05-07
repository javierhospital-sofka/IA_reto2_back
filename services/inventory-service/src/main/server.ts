import { createLogger } from "../../../../packages/shared-kernel/src";
import { loadInventoryConfig } from "../infrastructure/config/config";
import { createInventoryApp, createInventoryAppWithContainer } from "./app";

const config = loadInventoryConfig();
const { app, container } = createInventoryAppWithContainer(config);
const logger = createLogger({ service: "inventory-service" });

app.listen(config.port, () => {
  logger.info(`inventory-service listening on port ${config.port}`);
  void autoSeed();
});

/**
 * Auto-seed con retry: invoca el demo seed apenas el core-retail-service
 * esté reachable. Idempotente — si los inventarios ya existen, los reusa
 * sin duplicar.
 */
async function autoSeed(): Promise<void> {
  const maxAttempts = 10;
  const delayMs = 1500;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const stats = await container.demoSeedController.runSeed();
      if (stats.seededInventories > 0 || stats.reusedInventories > 0) {
        logger.info(
          { stats, attempt },
          `auto-seed completado: ${stats.seededInventories} inv nuevos / ${stats.reusedInventories} reusados`
        );
        return;
      }
      logger.warn({ attempt }, "auto-seed: catálogo vacío, reintentando");
    } catch (error) {
      logger.warn({ err: error, attempt }, "auto-seed intento falló");
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  logger.error("auto-seed: no se pudo completar tras varios intentos");
}

// Re-export para tests / herramientas externas que importen el app puro.
export { createInventoryApp };
