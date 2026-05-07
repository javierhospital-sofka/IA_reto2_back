import "dotenv/config";

export type InventoryConfig = {
  port: number;
  databaseUrl: string | undefined;
  coreRetailBaseUrl: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
};

const readNumber = (value: string | undefined, fallback: number): number => {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const loadInventoryConfig = (): InventoryConfig => ({
  port: readNumber(process.env.PORT, 3001),
  databaseUrl: process.env.DATABASE_URL,
  coreRetailBaseUrl: process.env.CORE_RETAIL_BASE_URL ?? "http://localhost:3002",
  jwtSecret: process.env.JWT_SECRET ?? "local-dev-secret-change-me",
  jwtIssuer: process.env.JWT_ISSUER ?? "retail-ia-center-local",
  jwtAudience: process.env.JWT_AUDIENCE ?? "retail-inventory"
});
