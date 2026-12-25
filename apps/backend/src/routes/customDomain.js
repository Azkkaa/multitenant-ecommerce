import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { env } from '../config/env.js';
import { strictLimiter } from '../middleware/security.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { verifyTenantOwner } from '../middleware/verifyTenantOwner.js';

const router = Router();

/**
 * FQDN Domain Validator
 * Rejects localhost, raw IPv4/IPv6, and primary SaaS subdomains
 */
function isValidCustomFQDN(domain) {
  if (!domain || typeof domain !== 'string') return false;

  const normalized = domain.toLowerCase().trim();
  const primary = env.PRIMARY_SAAS_DOMAIN.toLowerCase();

  // Reject localhost
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) {
    return false;
  }

  // Reject IPv4 addresses
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(normalized)) {
    return false;
  }

  // Reject primary SaaS domain and its subdomains
  if (normalized === primary || normalized.endsWith(`.${primary}`)) {
    return false;
  }

  // Validate FQDN structure (RFC 1123)
  const fqdnRegex = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63})+$/;
  return fqdnRegex.test(normalized);
}

const customDomainBodySchema = z.object({
  domain: z
    .string()
    .min(3, 'Domain must be at least 3 characters')
    .max(253, 'Domain cannot exceed 253 characters')
    .refine(isValidCustomFQDN, {
      message:
        'Domain must be a valid external FQDN (IPs, localhost, and primary SaaS subdomains are disallowed)'
    })
});

/**
 * POST /api/tenants/:tenantId/custom-domain
 * Registers custom domain with Cloudflare for SaaS and records DNS verification requirements
 */
router.post(
  '/:tenantId/custom-domain',
  strictLimiter,
  authenticate,
  requireRole('merchant'),
  verifyTenantOwner,
  async (req, res, next) => {
    try {
      const tenant = req.tenant;
      const { domain } = customDomainBodySchema.parse(req.body);

      if (tenant.subscription_status !== 'active') {
        return res.status(403).json({ error: 'Tenant subscription is inactive' });
      }

      // Call Cloudflare for SaaS Custom Hostnames API
      const cfResponse = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID}/custom_hostnames`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            hostname: domain,
            ssl: {
              method: 'http',
              type: 'dv'
            }
          })
        }
      );

      const cfData = await cfResponse.json();

      if (!cfResponse.ok || !cfData.success) {
        const errorMsg =
          cfData.errors?.[0]?.message || 'Failed to register custom hostname with Cloudflare';
        return res.status(400).json({ error: errorMsg });
      }

      const cfResult = cfData.result;
      const cfHostnameId = cfResult.id;
      const cfStatus = cfResult.status;
      const verificationRecord = cfResult.ownership_verification || null;

      // Save registration status into Supabase
      const { error: updateErr } = await supabase
        .from('tenants')
        .update({
          custom_domain: domain,
          cf_hostname_id: cfHostnameId,
          cf_status: cfStatus,
          cf_verification_txt: verificationRecord?.value || null
        })
        .eq('id', tenant.id);

      if (updateErr) {
        return next(updateErr);
      }

      // Return sanitized DNS instructions without leaking Cloudflare tokens or internal IDs
      return res.status(201).json({
        success: true,
        domain: domain,
        status: cfStatus,
        dnsInstructions: {
          cname: {
            type: 'CNAME',
            name: domain,
            target: `fallback.${env.PRIMARY_SAAS_DOMAIN}`
          },
          txt: verificationRecord
            ? {
                type: 'TXT',
                name: verificationRecord.name,
                value: verificationRecord.value
              }
            : null
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/tenants/:tenantId/custom-domain/status
 * Polls Cloudflare custom hostname verification & SSL status and synchronizes with Supabase
 */
router.get(
  '/:tenantId/custom-domain/status',
  strictLimiter,
  authenticate,
  requireRole('merchant'),
  verifyTenantOwner,
  async (req, res, next) => {
    try {
      const tenant = req.tenant;

      if (!tenant.cf_hostname_id) {
        return res.status(404).json({ error: 'No custom domain configured for this tenant' });
      }

      // Poll Cloudflare API
      const cfResponse = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID}/custom_hostnames/${tenant.cf_hostname_id}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const cfData = await cfResponse.json();

      if (!cfResponse.ok || !cfData.success) {
        return res.status(502).json({ error: 'Failed to poll Cloudflare custom hostname status' });
      }

      const status = cfData.result.status;
      const sslStatus = cfData.result.ssl?.status || 'unknown';

      // Synchronize status back to Supabase
      await supabase
        .from('tenants')
        .update({ cf_status: status })
        .eq('id', tenant.id);

      return res.json({
        domain: tenant.custom_domain,
        status: status,
        sslStatus: sslStatus
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
