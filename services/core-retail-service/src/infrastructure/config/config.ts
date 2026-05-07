import "dotenv/config";

export type CoreConfig = {
  port: number;
  databaseUrl: string | undefined;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  jwtExpiresIn: string;
  demoUserEmail: string;
  demoUserPassword: string;
};

const readNumber = (value: string | undefined, fallback: number): number => {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const loadCoreConfig = (): CoreConfig => ({
  port: readNumber(process.env.PORT, 3002),
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET ?? "local-dev-secret-change-me",
  jwtIssuer: process.env.JWT_ISSUER ?? "retail-ia-center-local",
  jwtAudience: process.env.JWT_AUDIENCE ?? "retail-inventory",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "2h",
  demoUserEmail: process.env.DEMO_USER_EMAIL ?? "admin.retail@sofka.local",
  demoUserPassword: process.env.DEMO_USER_PASSWORD ?? "RetailDemo2026!"
});
