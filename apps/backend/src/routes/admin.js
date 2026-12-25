import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

// Strictly protect all admin endpoints with JWT authentication + admin role check
router.use(authenticate, requireRole('admin'));

const storesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
  search: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\s-]{1,50}$/, 'Search must contain only alphanumeric characters, spaces, or hyphens (max 50 chars)')
    .optional()
});

const ADMIN_STORE_COLUMNS = [
  'id',
  'store_name',
  'subdomain',
  'custom_domain',
  'cf_status',
  'subscription_status',
  'created_at'
].join(', ');

/**
 * GET /api/admin/overview
 * Privacy-preserving aggregate platform counts using head-only Supabase queries.
 */
router.get('/overview', async (req, res, next) => {
  try {
    const results = await Promise.all([
      supabase.from('profile_user').select('id', { count: 'exact', head: true }),
      supabase.from('profile_merchant').select('id', { count: 'exact', head: true }),
      supabase.from('tenants').select('id', { count: 'exact', head: true }),
      supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('subscription_status', 'active'),
      supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('subscription_status', 'inactive'),
      supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('subscription_status', 'suspended'),
      supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('cf_status', 'active'),
      supabase.from('tenants').select('id', { count: 'exact', head: true }).eq('cf_status', 'pending')
    ]);

    for (const result of results) {
      if (result.error) {
        return next(result.error);
      }
    }

    const [
      customersRes,
      merchantsRes,
      totalStoresRes,
      activeStoresRes,
      inactiveStoresRes,
      suspendedStoresRes,
      domainsActiveRes,
      domainsPendingRes
    ] = results;

    return res.json({
      users: {
        totalCustomers: customersRes.count ?? 0,
        totalMerchants: merchantsRes.count ?? 0
      },
      stores: {
        total: totalStoresRes.count ?? 0,
        active: activeStoresRes.count ?? 0,
        inactive: inactiveStoresRes.count ?? 0,
        suspended: suspendedStoresRes.count ?? 0
      },
      domains: {
        active: domainsActiveRes.count ?? 0,
        pending: domainsPendingRes.count ?? 0
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/stores
 * Paginated, non-PII store operational directory with strict query validation.
 */
router.get('/stores', async (req, res, next) => {
  try {
    const { page, limit, status, search } = storesQuerySchema.parse(req.query);

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('tenants')
      .select(ADMIN_STORE_COLUMNS, { count: 'exact' });

    if (status) {
      query = query.eq('subscription_status', status);
    }

    if (search) {
      query = query.ilike('store_name', `%${search}%`);
    }

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return next(error);
    }

    const total = count ?? 0;
    const totalPages = Math.ceil(total / limit);

    return res.json({
      data: data || [],
      pagination: {
        page,
        limit,
        total,
        totalPages
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
