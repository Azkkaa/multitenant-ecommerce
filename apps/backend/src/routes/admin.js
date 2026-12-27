import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { logger } from '../lib/logger.js';
import { recordAuditLog } from '../lib/auditLog.js';
import { sanitizeString } from '../middleware/security.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

// Strictly protect all admin endpoints with JWT authentication + admin role check
router.use(authenticate, requireRole('admin'));

const emptyToUndefined = (val) => (val === '' ? undefined : val);

const tenantIdSchema = z.string().uuid('Invalid tenant ID format');

const storesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.preprocess(emptyToUndefined, z.enum(['active', 'inactive', 'suspended']).optional()),
  search: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(
        /^[a-zA-Z0-9\s-]{1,50}$/,
        'Search must contain only alphanumeric characters, spaces, or hyphens (max 50 chars)'
      )
      .optional()
  )
});

const updateStoreStatusSchema = z
  .object({
    status: z.enum(['active', 'inactive', 'suspended'], {
      errorMap: () => ({ message: 'Status must be active, inactive, or suspended' })
    }),
    reason: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null) return null;
        const cleaned = sanitizeString(val);
        return cleaned === '' ? null : cleaned;
      })
      .refine((val) => val === null || val.length <= 300, {
        message: 'Reason cannot exceed 300 characters'
      })
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === 'suspended' && (!data.reason || data.reason.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A reason of at least 5 characters is required when suspending a store.'
      });
    }
  });

const AUDIT_ACTIONS = [
  'STORE_SUSPENDED',
  'STORE_ACTIVATED',
  'STORE_DEACTIVATED',
  'RESERVED_SUBDOMAIN_ADDED',
  'RESERVED_SUBDOMAIN_REMOVED',
  'SUBSCRIPTION_PLAN_CREATED',
  'SUBSCRIPTION_PLAN_UPDATED'
];
const AUDIT_TARGET_TYPES = ['tenant', 'reserved_subdomain', 'subscription_plan'];

const planIdSchema = z.string().uuid('Invalid plan ID format');

const rejectEmptyStringForInt = (val) => (val === '' || val === null ? NaN : val);

const planNameSchema = z
  .string()
  .transform((val) => sanitizeString(val))
  .pipe(
    z
      .string()
      .min(2, 'Plan name must be at least 2 characters')
      .max(80, 'Plan name cannot exceed 80 characters')
  );

const planDescriptionSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const cleaned = sanitizeString(val);
    return cleaned === '' ? null : cleaned;
  })
  .refine((val) => val === undefined || val === null || val.length <= 400, {
    message: 'Description cannot exceed 400 characters'
  });

const planPriceMonthlySchema = z.preprocess(
  rejectEmptyStringForInt,
  z.coerce
    .number({ invalid_type_error: 'Monthly price must be an integer' })
    .int('Monthly price must be an integer')
    .min(0, 'Monthly price cannot be negative')
    .max(100000000, 'Monthly price cannot exceed 100,000,000 IDR')
);

const planPriceYearlySchema = z.preprocess(
  rejectEmptyStringForInt,
  z.coerce
    .number({ invalid_type_error: 'Yearly price must be an integer' })
    .int('Yearly price must be an integer')
    .min(0, 'Yearly price cannot be negative')
    .max(1000000000, 'Yearly price cannot exceed 1,000,000,000 IDR')
);

const planMaxProductsSchema = z.preprocess(
  (val) => (val === '' || val === null ? null : val),
  z.union([
    z.null(),
    z.coerce
      .number({ invalid_type_error: 'Max products must be an integer or null' })
      .int('Max products must be an integer')
      .min(1, 'Max products must be at least 1')
      .max(100000, 'Max products cannot exceed 100,000')
  ])
);

const planFeaturesSchema = z
  .array(
    z
      .string()
      .transform((val) => sanitizeString(val))
      .pipe(
        z
          .string()
          .min(1, 'Feature entry cannot be empty')
          .max(120, 'Each feature cannot exceed 120 characters')
      )
  )
  .max(15, 'A plan can have at most 15 features');

const planSortOrderSchema = z.preprocess(
  rejectEmptyStringForInt,
  z.coerce
    .number({ invalid_type_error: 'Sort order must be an integer' })
    .int('Sort order must be an integer')
    .min(0, 'Sort order must be at least 0')
    .max(999, 'Sort order cannot exceed 999')
);

const createPlanSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_-]{2,40}$/,
        'Plan code must be 2-40 lowercase letters, numbers, underscores, or hyphens'
      ),
    name: planNameSchema,
    description: planDescriptionSchema.default(null),
    priceMonthly: planPriceMonthlySchema,
    priceYearly: planPriceYearlySchema,
    maxProducts: planMaxProductsSchema.optional().default(null),
    allowCustomDomain: z.boolean().optional().default(false),
    features: planFeaturesSchema.optional().default([]),
    isActive: z.boolean().optional().default(true),
    sortOrder: planSortOrderSchema.optional().default(0)
  })
  .strict();

const updatePlanSchema = z
  .object({
    name: planNameSchema.optional(),
    description: planDescriptionSchema,
    priceMonthly: planPriceMonthlySchema.optional(),
    priceYearly: planPriceYearlySchema.optional(),
    maxProducts: planMaxProductsSchema.optional(),
    allowCustomDomain: z.boolean().optional(),
    features: planFeaturesSchema.optional(),
    isActive: z.boolean().optional(),
    sortOrder: planSortOrderSchema.optional()
  })
  .strict();

const reservedSubdomainIdSchema = z.string().uuid('Invalid reserved subdomain ID format');

const reservedSubdomainsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,63}$/i, 'Search must contain only letters, numbers, or hyphens (max 63 chars)')
      .optional()
  )
});

const createReservedSubdomainSchema = z
  .object({
    subdomain: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Subdomain must be at least 2 characters')
      .max(63, 'Subdomain cannot exceed 63 characters')
      .regex(
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
        'Subdomain must contain only lowercase letters, numbers, or hyphens and cannot start/end with a hyphen'
      ),
    reason: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null) return null;
        const cleaned = sanitizeString(val);
        return cleaned === '' ? null : cleaned;
      })
      .refine((val) => val === null || val.length <= 200, {
        message: 'Reason cannot exceed 200 characters'
      })
  })
  .strict();

const RESERVED_SUBDOMAIN_COLUMNS = [
  'id',
  'subdomain',
  'reason',
  'created_at',
  'profile_admin ( full_name, email )'
].join(', ');

const auditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  action: z.preprocess(emptyToUndefined, z.enum(AUDIT_ACTIONS).optional()),
  targetType: z.preprocess(emptyToUndefined, z.enum(AUDIT_TARGET_TYPES).optional())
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

const AUDIT_LOG_COLUMNS = [
  'id',
  'admin_id',
  'action',
  'target_type',
  'target_id',
  'reason',
  'metadata',
  'created_at',
  'profile_admin ( full_name, email )'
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
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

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

/**
 * PATCH /api/admin/stores/:tenantId/status
 * Moderates a tenant store's subscription status and records an accountable audit log entry.
 */
router.patch('/stores/:tenantId/status', async (req, res, next) => {
  try {
    const tenantId = tenantIdSchema.parse(req.params.tenantId);
    const { status, reason } = updateStoreStatusSchema.parse(req.body);
    const reqLog = req.log || logger;

    const { data: current, error: lookupError } = await supabase
      .from('tenants')
      .select('id, store_name, subdomain, subscription_status')
      .eq('id', tenantId)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!current) {
      return res.status(404).json({ error: 'Store not found' });
    }

    if (current.subscription_status === status) {
      return res.status(200).json({
        data: current,
        unchanged: true
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('tenants')
      .update({ subscription_status: status })
      .eq('id', tenantId)
      .select(ADMIN_STORE_COLUMNS)
      .single();

    if (updateError) {
      return next(updateError);
    }

    const action =
      status === 'suspended'
        ? 'STORE_SUSPENDED'
        : status === 'active'
        ? 'STORE_ACTIVATED'
        : 'STORE_DEACTIVATED';

    await recordAuditLog(
      {
        adminId: req.user.id,
        action,
        targetType: 'tenant',
        targetId: tenantId,
        reason: reason || null,
        metadata: {
          storeName: current.store_name,
          subdomain: current.subdomain,
          fromStatus: current.subscription_status,
          toStatus: status
        }
      },
      reqLog
    );

    reqLog.info(
      {
        adminId: req.user.id,
        tenantId,
        from: current.subscription_status,
        to: status
      },
      'Admin updated store subscription status'
    );

    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/audit-logs
 * Lists paginated admin moderation audit trail with optional action and targetType filters.
 */
router.get('/audit-logs', async (req, res, next) => {
  try {
    const { page, limit, action, targetType } = auditLogsQuerySchema.parse(req.query);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('audit_logs')
      .select(AUDIT_LOG_COLUMNS, { count: 'exact' });

    if (action) {
      query = query.eq('action', action);
    }

    if (targetType) {
      query = query.eq('target_type', targetType);
    }

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return next(error);
    }

    const total = count ?? 0;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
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

/**
 * GET /api/admin/reserved-subdomains
 * Lists paginated reserved subdomains with optional search filtering.
 */
router.get('/reserved-subdomains', async (req, res, next) => {
  try {
    const { page, limit, search } = reservedSubdomainsQuerySchema.parse(req.query);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('reserved_subdomains')
      .select(RESERVED_SUBDOMAIN_COLUMNS, { count: 'exact' });

    if (search) {
      query = query.ilike('subdomain', `%${search.toLowerCase()}%`);
    }

    const { data, count, error } = await query
      .order('subdomain', { ascending: true })
      .range(from, to);

    if (error) {
      return next(error);
    }

    const total = count ?? 0;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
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

/**
 * POST /api/admin/reserved-subdomains
 * Adds a subdomain to the reserved blocklist and logs the action to audit_logs.
 */
router.post('/reserved-subdomains', async (req, res, next) => {
  try {
    const { subdomain, reason } = createReservedSubdomainSchema.parse(req.body);
    const reqLog = req.log || logger;

    const { data: inserted, error } = await supabase
      .from('reserved_subdomains')
      .insert({
        subdomain,
        reason,
        created_by: req.user.id
      })
      .select(RESERVED_SUBDOMAIN_COLUMNS)
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          error: 'Subdomain is already in the reserved list.'
        });
      }
      return next(error);
    }

    await recordAuditLog(
      {
        adminId: req.user.id,
        action: 'RESERVED_SUBDOMAIN_ADDED',
        targetType: 'reserved_subdomain',
        targetId: inserted.id,
        reason: inserted.reason,
        metadata: { subdomain: inserted.subdomain }
      },
      reqLog
    );

    reqLog.info(
      { adminId: req.user.id, reservedSubdomainId: inserted.id, subdomain: inserted.subdomain },
      'Admin added reserved subdomain'
    );

    return res.status(201).json({ data: inserted });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/admin/reserved-subdomains/:id
 * Removes a subdomain from the reserved blocklist and logs the action to audit_logs.
 */
router.delete('/reserved-subdomains/:id', async (req, res, next) => {
  try {
    const id = reservedSubdomainIdSchema.parse(req.params.id);
    const reqLog = req.log || logger;

    const { data: existing, error: lookupError } = await supabase
      .from('reserved_subdomains')
      .select('id, subdomain')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!existing) {
      return res.status(404).json({ error: 'Reserved subdomain not found' });
    }

    const { error: deleteError } = await supabase
      .from('reserved_subdomains')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return next(deleteError);
    }

    await recordAuditLog(
      {
        adminId: req.user.id,
        action: 'RESERVED_SUBDOMAIN_REMOVED',
        targetType: 'reserved_subdomain',
        targetId: existing.id,
        reason: null,
        metadata: { subdomain: existing.subdomain }
      },
      reqLog
    );

    reqLog.info(
      { adminId: req.user.id, reservedSubdomainId: existing.id, subdomain: existing.subdomain },
      'Admin removed reserved subdomain'
    );

    return res.status(200).json({
      deleted: true,
      id: existing.id
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/plans
 * Lists all subscription plans ordered by sort_order ascending, then created_at ascending.
 */
router.get('/plans', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      return next(error);
    }

    return res.status(200).json({
      data: data || []
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/plans
 * Creates a new subscription plan and records an audit log entry.
 */
router.post('/plans', async (req, res, next) => {
  try {
    const parsed = createPlanSchema.parse(req.body);
    const reqLog = req.log || logger;

    const { data: inserted, error } = await supabase
      .from('subscription_plans')
      .insert({
        code: parsed.code,
        name: parsed.name,
        description: parsed.description ?? null,
        price_monthly: parsed.priceMonthly,
        price_yearly: parsed.priceYearly,
        max_products: parsed.maxProducts,
        allow_custom_domain: parsed.allowCustomDomain,
        features: parsed.features,
        is_active: parsed.isActive,
        sort_order: parsed.sortOrder
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'Plan code already exists.' });
      }
      return next(error);
    }

    await recordAuditLog(
      {
        adminId: req.user.id,
        action: 'SUBSCRIPTION_PLAN_CREATED',
        targetType: 'subscription_plan',
        targetId: inserted.id,
        reason: null,
        metadata: {
          code: inserted.code,
          name: inserted.name,
          priceMonthly: inserted.price_monthly,
          priceYearly: inserted.price_yearly
        }
      },
      reqLog
    );

    reqLog.info(
      { adminId: req.user.id, planId: inserted.id, code: inserted.code },
      'Admin created subscription plan'
    );

    return res.status(201).json({ data: inserted });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/admin/plans/:id
 * Updates an existing subscription plan (code is immutable) and records an audit log entry.
 */
router.patch('/plans/:id', async (req, res, next) => {
  try {
    const planId = planIdSchema.parse(req.params.id);
    const parsed = updatePlanSchema.parse(req.body);
    const reqLog = req.log || logger;

    const dbUpdates = {};
    if (parsed.name !== undefined) dbUpdates.name = parsed.name;
    if (parsed.description !== undefined) dbUpdates.description = parsed.description;
    if (parsed.priceMonthly !== undefined) dbUpdates.price_monthly = parsed.priceMonthly;
    if (parsed.priceYearly !== undefined) dbUpdates.price_yearly = parsed.priceYearly;
    if (parsed.maxProducts !== undefined) dbUpdates.max_products = parsed.maxProducts;
    if (parsed.allowCustomDomain !== undefined) {
      dbUpdates.allow_custom_domain = parsed.allowCustomDomain;
    }
    if (parsed.features !== undefined) dbUpdates.features = parsed.features;
    if (parsed.isActive !== undefined) dbUpdates.is_active = parsed.isActive;
    if (parsed.sortOrder !== undefined) dbUpdates.sort_order = parsed.sortOrder;

    if (Object.keys(dbUpdates).length === 0) {
      return res.status(400).json({ error: 'No valid fields provided for update' });
    }

    const { data: current, error: lookupError } = await supabase
      .from('subscription_plans')
      .select('*')
      .eq('id', planId)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!current) {
      return res.status(404).json({ error: 'Subscription plan not found' });
    }

    dbUpdates.updated_at = new Date().toISOString();

    const { data: updated, error: updateError } = await supabase
      .from('subscription_plans')
      .update(dbUpdates)
      .eq('id', planId)
      .select('*')
      .single();

    if (updateError) {
      return next(updateError);
    }

    await recordAuditLog(
      {
        adminId: req.user.id,
        action: 'SUBSCRIPTION_PLAN_UPDATED',
        targetType: 'subscription_plan',
        targetId: updated.id,
        reason: null,
        metadata: {
          code: updated.code,
          name: updated.name,
          fromPriceMonthly: current.price_monthly,
          toPriceMonthly: updated.price_monthly,
          isActive: updated.is_active
        }
      },
      reqLog
    );

    reqLog.info(
      {
        adminId: req.user.id,
        planId: updated.id,
        code: updated.code,
        updatedFields: Object.keys(dbUpdates)
      },
      'Admin updated subscription plan'
    );

    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
