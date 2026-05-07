import { createLogger } from "../../../../packages/shared-kernel/src";
import { loadCoreConfig } from "../infrastructure/config/config";
import { createCoreApp } from "./app";

const config = loadCoreConfig();
const app = createCoreApp(config);
const logger = createLogger({ service: "core-retail-service" });

app.listen(config.port, () => {
  logger.info(`core-retail-service listening on port ${config.port}`);
});
