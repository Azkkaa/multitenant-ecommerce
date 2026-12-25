import { z } from 'zod';
import { logger } from '../lib/logger.js';

/**
 * Centralized Error Handling Middleware
 * Sanitizes errors, catches validation issues, logs with Pino, and prevents schema leakage.
 */
export function errorHandler(err, req, res, next) {
  const reqLog = req.log || logger;
  const requestId = req.id || req.headers?.['x-request-id'] || null;

  // Catch Zod Validation Errors
  if (err instanceof z.ZodError) {
    const fieldErrors = err.errors.map((e) => ({
      field: e.path.join('.') || 'body',
      message: e.message
    }));

    return res.status(400).json({
      error: 'Validation Error',
      details: fieldErrors,
      requestId
    });
  }

  // Catch Malformed JSON Payloads
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: 'Malformed JSON payload',
      requestId
    });
  }

  // Catch Payload Size Limit Breaches
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Payload exceeds maximum size limit (50kb)',
      requestId
    });
  }

  // Catch explicit operational HTTP errors (e.g. 503 service unavailable)
  if (typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600) {
    const logMethod = err.statusCode >= 500 ? 'error' : 'warn';
    reqLog[logMethod]({ err, statusCode: err.statusCode, requestId }, err.message);

    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      requestId
    });
  }

  // Log unhandled server error with contextual requestId
  reqLog.error({ err, requestId }, 'Unhandled server error');

  // Return generic 500 response without leaking stack traces or database internals
  return res.status(500).json({
    error: 'An internal server error occurred',
    requestId
  });
}
