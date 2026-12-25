import { supabase } from '../lib/supabase.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { logger } from '../lib/logger.js';

/**
 * Optional Customer JWT Authentication Middleware
 * Attaches req.user when a valid tenant-matched customer Bearer token is provided;
 * otherwise leaves req.user as null so guest checkout continues unaffected.
 */
export async function optionalAuthenticate(req, res, next) {
  req.user = null;

  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next();
  }

  try {
    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      return next();
    }

    if (!decoded?.sub || decoded.role !== 'customer') {
      return next();
    }

    const { data: profile, error: profileError } = await supabase
      .from('profile_user')
      .select('id, tenant_id, email, full_name, phone, email_verified, phone_verified')
      .eq('id', decoded.sub)
      .maybeSingle();

    if (profileError) {
      (req.log || logger).warn(
        { err: profileError, accountId: decoded.sub, requestId: req.id },
        'Optional customer profile lookup failed; continuing as guest'
      );
      return next();
    }

    if (!profile) {
      return next();
    }

    if (req.tenant && profile.tenant_id !== req.tenant.id) {
      return next();
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name || null,
      role: 'customer',
      tenantId: profile.tenant_id,
      phone: profile.phone || null,
      emailVerified: Boolean(profile.email_verified),
      phoneVerified: Boolean(profile.phone_verified)
    };
    req.accessToken = token;

    return next();
  } catch (err) {
    (req.log || logger).warn(
      { err, requestId: req.id },
      'Optional customer authentication failed; continuing as guest'
    );
    req.user = null;
    return next();
  }
}
