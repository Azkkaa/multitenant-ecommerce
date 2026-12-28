import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Strict Security Headers via Helmet
 */
export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:']
    }
  }
});

/**
 * Guard Against VPS Payload Exhaustion (Max 50kb)
 */
export const jsonBodyParser = express.json({ limit: '50kb' });

/**
 * General API Rate Limiter: 100 requests per 15 minutes per IP
 */
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again in 15 minutes.' }
});

/**
 * Strict Sensitive Endpoint Limiter (Checkout & Cloudflare API): 15 requests per 15 minutes per IP
 */
export const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for sensitive operation, please try again in 15 minutes.' }
});

/**
 * Authentication Endpoint Limiter (/api/auth/*): 10 requests per 15 minutes per IP
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again in 15 minutes.' }
});

/**
 * Strict Guest Checkout Rate Limiter: 3 requests per 30 minutes per IP for unauthenticated guests.
 * Authenticated customers (req.user present) bypass this limiter.
 */
export const guestCheckoutLimiter = rateLimit({
  windowMs: 30 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => Boolean(req.user),
  handler: (req, res, _next, options) => {
    req.log?.warn(
      { tenantId: req.tenant?.id || null, ip: req.ip, code: 'GUEST_RATE_LIMITED' },
      'Guest checkout rate limit exceeded'
    );
    return res.status(options.statusCode).json({
      error: 'Too many guest checkout attempts. Please sign in to continue.',
      code: 'GUEST_RATE_LIMITED'
    });
  }
});

/**
 * Strip HTML Tags and Dangerous Control Characters
 */
export function sanitizeString(val) {
  if (typeof val !== 'string') return val;
  return val
    .replace(/[<>]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();
}

const RAW_CREDENTIAL_KEYS = new Set(['password', 'refreshToken']);

/**
 * Deep Input Sanitizer for Objects and Arrays
 */
export function sanitizeData(data) {
  if (typeof data === 'string') {
    return sanitizeString(data);
  }
  if (Array.isArray(data)) {
    return data.map(sanitizeData);
  }
  if (data !== null && typeof data === 'object') {
    const cleaned = {};
    for (const [key, value] of Object.entries(data)) {
      cleaned[key] = RAW_CREDENTIAL_KEYS.has(key) ? value : sanitizeData(value);
    }
    return cleaned;
  }
  return data;
}

/**
 * Input Sanitization Middleware
 */
export const inputSanitizer = (req, res, next) => {
  if (req.body) req.body = sanitizeData(req.body);
  if (req.query) req.query = sanitizeData(req.query);
  if (req.params) req.params = sanitizeData(req.params);
  next();
};

/**
 * Dynamic CORS Middleware
 * - Storefront routes: Allows active tenant domains or localhost in development
 * - Management routes: Strictly locked to process.env.MANAGEMENT_ORIGIN
 */
export const dynamicCors = (req, res, next) => {
  const origin = req.headers.origin;
  const path = req.originalUrl || req.path || '';

  if (!origin) {
    return next();
  }

  const isManagementRoute =
    path.startsWith('/api/tenants') ||
    path.startsWith('/api/merchant') ||
    path.startsWith('/api/auth') ||
    path.startsWith('/api/admin') ||
    path.startsWith('/api/plans');
  const isStorefrontRoute = path.startsWith('/api/storefront');

  if (isManagementRoute) {
    if (origin === env.MANAGEMENT_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      return res.status(403).json({ error: 'CORS policy: Management origin disallowed.' });
    }
  } else if (isStorefrontRoute) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Tenant-Domain, Authorization');
  } else {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  next();
};
