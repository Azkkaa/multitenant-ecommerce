import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { logger } from '../lib/logger.js';

const uuidSchema = z.string().uuid('Invalid tenant ID format');

const TENANT_OWNER_COLUMNS = [
  'id',
  'owner_id',
  'store_name',
  'subdomain',
  'custom_domain',
  'cf_hostname_id',
  'cf_status',
  'cf_verification_txt',
  'theme_color',
  'logo_url',
  'description',
  'subscription_status'
].join(', ');

/**
 * Anti-IDOR Ownership Verification Middleware
 * Must execute after `authenticate`.
 * Ensures the authenticated merchant owns the requested tenant resource.
 */
export async function verifyTenantOwner(req, res, next) {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const tenantId = uuidSchema.parse(req.params.tenantId);

    const { data: tenant, error } = await supabase
      .from('tenants')
      .select(TENANT_OWNER_COLUMNS)
      .eq('id', tenantId)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    // Strict IDOR protection
    if (!tenant.owner_id || tenant.owner_id !== req.user.id) {
      const reqLog = req.log || logger;
      reqLog.warn(
        {
          userId: req.user.id,
          tenantId: tenant.id,
          requestId: req.id
        },
        'IDOR attempt blocked: user does not own storefront'
      );

      return res.status(403).json({
        error: 'Access denied: you do not own this storefront'
      });
    }

    req.tenant = tenant;
    next();
  } catch (err) {
    next(err);
  }
}
