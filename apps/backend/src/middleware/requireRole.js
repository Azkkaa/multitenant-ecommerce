import { logger } from '../lib/logger.js';

/**
 * Role-Based Access Control (RBAC) Middleware Factory
 * Authorizes requests only if req.user.role matches one of the allowedRoles.
 *
 * @param {...string} allowedRoles
 * @returns {import('express').RequestHandler}
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      const reqLog = req.log || logger;
      reqLog.warn(
        {
          userId: req.user.id,
          role: req.user.role,
          allowedRoles
        },
        'RBAC access denied'
      );

      return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }

    next();
  };
}
