import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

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
 * - Production: strictly resolves tenant from X-Forwarded-Host / Host headers only.
 * - Non-production: allows ?tenant= query or X-Tenant-Domain header override for local dev.
 * - Resolves active merchant against Supabase and protects against internal schema disclosure.
 */
export async function tenantResolver(req, res, next) {
  try {
    const isProduction = env.NODE_ENV === 'production' || process.env.NODE_ENV === 'production';

    const forwardedHost = req.headers['x-forwarded-host'];
    const firstForwardedHost =
      typeof forwardedHost === 'string' ? forwardedHost.split(',')[0].trim() : '';
    const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';

    let rawDomain;
    if (isProduction) {
      rawDomain = firstForwardedHost || hostHeader;
    } else {
      const queryTenant = typeof req.query?.tenant === 'string' ? req.query.tenant.trim() : '';
      const headerOverride =
        typeof req.headers['x-tenant-domain'] === 'string'
          ? req.headers['x-tenant-domain'].trim()
          : '';
      rawDomain = queryTenant || headerOverride || firstForwardedHost || hostHeader;
    }

    if (!rawDomain || typeof rawDomain !== 'string') {
      return res.status(400).json({ error: 'Missing required tenant host header' });
    }

    // Strip port if present (e.g. localhost:3000 -> localhost)
    const cleanHost = rawDomain.split(':')[0].trim().toLowerCase();

    // Strict regex validation
    const validation = hostnameSchema.safeParse(cleanHost);
    if (!validation.success) {
      return res.status(400).json({ error: 'Invalid tenant host format' });
    }

    const primaryDomain = env.PRIMARY_SAAS_DOMAIN.toLowerCase();
    const isSubdomainOfPrimary = cleanHost.endsWith(`.${primaryDomain}`);

    let query = supabase
      .from('tenants')
      .select(
        'id, owner_id, store_name, store_address, subdomain, custom_domain, theme_color, logo_url, description, subscription_status'
      );

    if (isSubdomainOfPrimary) {
      const subdomain = cleanHost.slice(0, -(primaryDomain.length + 1));
      query = query.eq('subdomain', subdomain);
    } else {
      query = query.eq('custom_domain', cleanHost);
    }

    const { data: tenant, error } = await query.maybeSingle();

    if (error) {
      return next(error);
    }

    if (!tenant) {
      return res.status(404).json({
        error: 'Toko tidak ditemukan.',
        code: 'TENANT_NOT_FOUND'
      });
    }

    if (tenant.subscription_status === 'suspended') {
      (req.log || logger).warn(
        { tenantId: tenant.id, host: cleanHost, code: 'TENANT_SUSPENDED' },
        'Storefront access blocked: tenant suspended'
      );
      return res.status(403).json({
        error: 'Toko ini sedang ditangguhkan sementara.',
        code: 'TENANT_SUSPENDED',
        storeName: tenant.store_name
      });
    }

    if (tenant.subscription_status !== 'active') {
      (req.log || logger).warn(
        {
          tenantId: tenant.id,
          host: cleanHost,
          subscriptionStatus: tenant.subscription_status,
          code: 'TENANT_INACTIVE'
        },
        'Storefront access blocked: tenant inactive'
      );
      return res.status(403).json({
        error: 'Toko ini belum aktif atau masa berlangganan telah berakhir.',
        code: 'TENANT_INACTIVE',
        storeName: tenant.store_name
      });
    }

    // Attach strictly sanitized tenant object to request (owner_id stays server-side only)
    req.tenant = {
      id: tenant.id,
      owner_id: tenant.owner_id,
      store_name: tenant.store_name,
      store_address: tenant.store_address || null,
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
