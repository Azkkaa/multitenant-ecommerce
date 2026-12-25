import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { env } from '../config/env.js';

/**
 * Strict Hostname Format Schema (RFC 1123 compliant)
 */
const hostnameSchema = z
  .string()
  .min(1)
  .max(253)
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/, {
    message: 'Invalid hostname format'
  });

/**
 * Multi-Tenant Domain Resolver Middleware
 * - Inspects X-Tenant-Domain header.
 * - Resolves active merchant against Supabase.
 * - Protects against internal schema disclosure.
 */
export async function tenantResolver(req, res, next) {
  try {
    const rawDomain = req.headers['x-tenant-domain'];

    if (!rawDomain || typeof rawDomain !== 'string') {
      return res.status(400).json({ error: 'Missing required X-Tenant-Domain header' });
    }

    // Strip port in development if present (e.g. localhost:3000 -> localhost)
    const cleanHost = rawDomain.split(':')[0].trim().toLowerCase();

    // Strict regex validation
    const validation = hostnameSchema.safeParse(cleanHost);
    if (!validation.success) {
      return res.status(400).json({ error: 'Invalid X-Tenant-Domain header format' });
    }

    const primaryDomain = env.PRIMARY_SAAS_DOMAIN.toLowerCase();
    const isSubdomainOfPrimary = cleanHost.endsWith(`.${primaryDomain}`);

    let query = supabase
      .from('tenants')
      .select('id, store_name, subdomain, custom_domain, theme_color, logo_url, description, subscription_status');

    if (isSubdomainOfPrimary) {
      const subdomain = cleanHost.slice(0, -(primaryDomain.length + 1));
      query = query.eq('subdomain', subdomain);
    } else {
      query = query.eq('custom_domain', cleanHost);
    }

    const { data: tenant, error } = await query.maybeSingle();

    if (error || !tenant || tenant.subscription_status !== 'active') {
      return res.status(404).json({ error: 'Storefront not found or inactive' });
    }

    // Attach strictly sanitized tenant object to request
    req.tenant = {
      id: tenant.id,
      store_name: tenant.store_name,
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      theme_color: tenant.theme_color,
      logo_url: tenant.logo_url,
      description: tenant.description
    };

    next();
  } catch (err) {
    next(err);
  }
}
