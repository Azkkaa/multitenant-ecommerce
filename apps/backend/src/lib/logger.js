import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const logLevel = process.env.LOG_LEVEL || 'info';

/**
 * Security Redaction Paths
 * Masks credentials, session tokens, and customer PII
 */
const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.body.customerWhatsapp',
  'req.body.shippingAddress',
  'req.body.password',
  'req.body.refreshToken',
  'req.body.otp',
  'req.body.code',
  'req.body.phone'
];

/**
 * Centralized Application Logger
 * - Development: Formatted single-line colorized output via pino-pretty
 * - Production: High-performance structured JSON for PM2 and log aggregators
 */
export const logger = pino({
  level: logLevel,
  redact: {
    paths: redactPaths,
    censor: '[REDACTED]'
  },
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
            singleLine: true,
            ignore: 'pid,hostname'
          }
        }
      })
});
