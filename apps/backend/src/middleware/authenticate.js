import { supabase } from '../lib/supabase.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { logger } from '../lib/logger.js';

const ROLE_TABLE_CONFIG = {
  admin: {
    table: 'profile_admin',
    columns: 'id, email, full_name'
  },
  merchant: {
    table: 'profile_merchant',
    columns: 'id, email, full_name, phone, email_verified, phone_verified'
  },
  customer: {
    table: 'profile_user',
    columns: 'id, tenant_id, email, full_name, phone, email_verified, phone_verified'
  }
};

/**
 * Custom JWT Authentication Middleware
 * Verifies Bearer access token via jsonwebtoken and resolves the authoritative
 * account record from profile_admin, profile_merchant, or profile_user.
 */
export async function authenticate(req, res, next) {
  const reqLog = req.log || logger;

  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || typeof authHeader !== 'string') {
      return res.status(401).json({ error: 'Missing authorization header' });
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
      return res.status(401).json({ error: 'Malformed authorization header' });
    }

    const token = parts[1];
    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }

    const roleConfig = decoded?.role ? ROLE_TABLE_CONFIG[decoded.role] : null;
    if (!decoded?.sub || !roleConfig) {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }

    const { data: profile, error: profileError } = await supabase
      .from(roleConfig.table)
      .select(roleConfig.columns)
      .eq('id', decoded.sub)
      .maybeSingle();

    if (profileError) {
      reqLog.error(
        { err: profileError, accountId: decoded.sub, role: decoded.role, requestId: req.id },
        'Failed to load account profile during authentication'
      );
      return res
        .status(500)
        .json({ error: 'An internal server error occurred', requestId: req.id || null });
    }

    if (!profile) {
      reqLog.warn(
        { accountId: decoded.sub, role: decoded.role, requestId: req.id },
        'Authenticated JWT subject has no matching account row'
      );
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }

    // Strict tenant isolation for storefront customer accounts
    if (decoded.role === 'customer' && req.tenant && profile.tenant_id !== req.tenant.id) {
      reqLog.warn(
        {
          accountId: profile.id,
          tokenTenantId: profile.tenant_id,
          requestTenantId: req.tenant.id,
          requestId: req.id
        },
        'Customer token rejected due to tenant mismatch'
      );
      return res.status(403).json({ error: 'Account does not belong to this store' });
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name || null,
      role: decoded.role,
      tenantId: decoded.role === 'customer' ? profile.tenant_id : null,
      phone: profile.phone || null,
      emailVerified: decoded.role === 'admin' ? true : Boolean(profile.email_verified),
      phoneVerified: decoded.role === 'admin' ? true : Boolean(profile.phone_verified)
    };
    req.accessToken = token;

    next();
  } catch (err) {
    next(err);
  }
}
