/**
 * Logger estructurado compartido.
 *
 * Usa Pino para emitir JSON en producción (digestible por agregadores) y
 * formato pretty + colores en desarrollo. Cada servicio recibe un logger
 * con su nombre (`bindings.service`) para que los logs sean filtrables.
 *
 * Reglas:
 *  - Nunca `console.log` en código de producción. Use `logger.info/.warn/.error`.
 *  - Errores: `logger.error({ err: error, requestId }, 'mensaje')` para que Pino
 *    serialice la stack trace correctamente.
 *  - El `requestId` se inyecta automáticamente por el middleware
 *    `pino-http` y queda disponible en `request.log` y `request.id`.
 */

import { pino, type Logger, type LoggerOptions } from "pino";

export type { Logger };

export interface CreateLoggerOptions {
  service: string;
  /** Override del nivel; por defecto usa env LOG_LEVEL o 'info'. */
  level?: string;
  /** Si es true (default en NODE_ENV=development), usa pino-pretty para human-readable output. */
  pretty?: boolean;
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const isDev =
    options.pretty ?? (process.env.NODE_ENV ?? "development") !== "production";
  const level = options.level ?? process.env.LOG_LEVEL ?? "info";

  const config: LoggerOptions = {
    level,
    base: { service: options.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie", "*.password"],
      censor: "[REDACTED]"
    }
  };

  if (isDev) {
    return pino({
      ...config,
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:HH:MM:ss",
          ignore: "pid,hostname,service",
          messageFormat: "[{service}] {msg}"
        }
      }
    });
  }

  return pino(config);
}
