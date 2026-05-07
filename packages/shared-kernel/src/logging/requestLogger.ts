/**
 * HTTP request logger middleware (pino-http).
 *
 * - Asigna un `request.id` UUID por petición (vía header `X-Request-Id` si
 *   viene, generado si no).
 * - Propaga el id en la respuesta (header `X-Request-Id`) para correlación.
 * - Loggea cada request al completar con duración + status + método + path.
 * - Reduce el ruido excluyendo los health probes.
 */

import { randomUUID } from "crypto";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import type { RequestHandler } from "express";

export function createRequestLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers["x-request-id"];
      const id = typeof incoming === "string" && incoming.length > 0 ? incoming : randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    customLogLevel: (_req, res, error) => {
      if (error) return "error";
      if (res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    customSuccessMessage: (req, res) => `${req.method} ${req.url} → ${res.statusCode}`,
    customErrorMessage: (req, res, error) =>
      `${req.method} ${req.url} → ${res.statusCode} (${error.message})`,
    autoLogging: {
      // No loggear health probes para no inundar.
      ignore: (req) => req.url === "/health" || req.url === "/ready"
    },
    serializers: {
      req: (req) => ({
        id: req.id,
        method: req.method,
        url: req.url
      }),
      res: (res) => ({
        statusCode: res.statusCode
      })
    }
  });
}
