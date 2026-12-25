import pinoHttp from 'pino-http';
import crypto from 'node:crypto';
import { logger } from '../lib/logger.js';

/**
 * Production-Grade HTTP Request Logger Middleware
 * - Enforces unique request IDs and attaches X-Request-Id header.
 * - Dynamically scales log levels based on HTTP status codes.
 * - Enriches log entries with multi-tenant context.
 * - Serializes minimal payloads to conserve memory on 2GB RAM VPS.
 */
export const requestLogger = pinoHttp({
  logger,
  genReqId: (req, res) => {
    const existing = req.headers['x-request-id'];
    const id = typeof existing === 'string' && existing.trim().length > 0
      ? existing.trim()
      : crypto.randomUUID();

    res.setHeader('X-Request-Id', id);
    return id;
  },
  customLogLevel: (req, res, err) => {
    if (res.statusCode >= 500 || err) {
      return 'error';
    }
    if (res.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  customProps: (req) => ({
    tenantDomain: req.headers['x-tenant-domain'] || null,
    tenantId: req.tenant?.id || null
  }),
  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url,
      tenantDomain: req.headers ? req.headers['x-tenant-domain'] : undefined,
      remoteAddress: req.socket?.remoteAddress
    }),
    res: (res) => ({
      statusCode: res.statusCode
    })
  }
});
