import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import {
  issueSessionTokens,
  rotateRefreshToken,
  revokeRefreshToken
} from '../lib/jwt.js';
import { logger } from '../lib/logger.js';
import { authLimiter, sanitizeString } from '../middleware/security.js';
import { tenantResolver } from '../middleware/tenantResolver.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

const BCRYPT_SALT_ROUNDS = 10;

const registerSchema = z.object({
  fullName: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(2, 'Full name must be at least 2 characters')
        .max(100, 'Full name cannot exceed 100 characters')
    ),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password cannot exceed 72 characters')
    .regex(/[a-zA-Z]/, 'Password must contain at least 1 letter')
    .regex(/[0-9]/, 'Password must contain at least 1 number')
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required')
});

const ordersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(10)
});

const claimOrdersSchema = z
  .object({
    orderCodes: z
      .array(z.string().trim().min(4, 'Invalid order code').max(40, 'Invalid order code'))
      .min(1, 'At least one order code is required')
      .max(20, 'Maximum 20 order codes per request')
  })
  .strict();

const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .transform((val) => sanitizeString(val))
      .pipe(
        z
          .string()
          .min(2, 'Full name must be at least 2 characters')
          .max(100, 'Full name cannot exceed 100 characters')
      )
  })
  .strict();

/**
 * POST /api/storefront/auth/register
 * Creates a tenant-isolated customer account in public.profile_user.
 */
router.post('/auth/register', tenantResolver, authLimiter, async (req, res, next) => {
  try {
    const { fullName, email, password } = registerSchema.parse(req.body);
    const reqLog = req.log || logger;

    const { data: existingCustomer, error: lookupError } = await supabase
      .from('profile_user')
      .select('id')
      .eq('tenant_id', req.tenant.id)
      .eq('email', email)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (existingCustomer) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const { data: createdUser, error: insertError } = await supabase
      .from('profile_user')
      .insert({
        tenant_id: req.tenant.id,
        email,
        password_hash: passwordHash,
        full_name: fullName,
        email_verified: false,
        phone_verified: false
      })
      .select('id')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        return res.status(409).json({ error: 'Email is already registered' });
      }
      return next(insertError);
    }

    reqLog.info(
      { accountId: createdUser.id, tenantId: req.tenant.id },
      'Customer account registered'
    );

    return res.status(201).json({
      message: 'Registration successful. Please sign in to continue.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/auth/login
 * Authenticates a tenant-scoped customer from public.profile_user via bcrypt + Custom JWT.
 */
router.post('/auth/login', tenantResolver, authLimiter, async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const { data: user, error: lookupError } = await supabase
      .from('profile_user')
      .select('id, tenant_id, email, password_hash, full_name, phone, email_verified, phone_verified')
      .eq('tenant_id', req.tenant.id)
      .eq('email', email)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const session = await issueSessionTokens({
      accountId: user.id,
      role: 'customer',
      tenantId: req.tenant.id
    });

    return res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: 'customer',
        tenantId: user.tenant_id,
        phone: user.phone || null,
        emailVerified: Boolean(user.email_verified),
        phoneVerified: Boolean(user.phone_verified)
      },
      session
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/auth/refresh
 * Rotates a valid customer refresh token strictly scoped to the active tenant.
 */
router.post('/auth/refresh', tenantResolver, authLimiter, async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const session = await rotateRefreshToken(refreshToken, ['customer'], req.tenant.id);

    return res.status(200).json({ session });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/auth/logout
 * Revokes the provided refresh token if present.
 */
router.post('/auth/logout', tenantResolver, async (req, res, next) => {
  try {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken === 'string' && refreshToken.trim()) {
      await revokeRefreshToken(refreshToken.trim());
    }

    return res.status(200).json({ loggedOut: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/storefront/auth/me
 * Returns the authenticated customer's profile scoped to the active tenant.
 */
router.get('/auth/me', tenantResolver, authenticate, requireRole('customer'), (req, res) => {
  return res.status(200).json({
    user: req.user
  });
});

/**
 * PATCH /api/storefront/profile
 * Updates the authenticated customer's profile name only (strictly scoped to tenant).
 */
router.patch(
  '/profile',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const { fullName } = updateProfileSchema.parse(req.body);

      const { data: updated, error } = await supabase
        .from('profile_user')
        .update({ full_name: fullName })
        .eq('id', req.user.id)
        .eq('tenant_id', req.tenant.id)
        .select('full_name')
        .single();

      if (error) {
        return next(error);
      }

      (req.log || logger).info(
        { accountId: req.user.id, tenantId: req.tenant.id },
        'Customer profile updated'
      );

      return res.status(200).json({
        user: {
          ...req.user,
          fullName: updated.full_name
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/storefront/orders
 * Lists the authenticated customer's order history strictly isolated to the active tenant.
 */
router.get(
  '/orders',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const { page, limit } = ordersQuerySchema.parse(req.query);
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      const { data, error, count } = await supabase
        .from('orders')
        .select(
          'id, order_code, customer_name, courier, payment_method, payment_status, snap_token, snap_redirect_url, paid_at, shipping_cost, total_amount, status, created_at, order_items ( id, product_id, quantity, unit_price, products ( name, image_url ) )',
          { count: 'exact' }
        )
        .eq('tenant_id', req.tenant.id)
        .eq('customer_id', req.user.id)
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
  }
);

/**
 * POST /api/storefront/orders/claim
 * Permanently attaches unclaimed guest orders matching `orderCodes` to the authenticated customer.
 */
router.post(
  '/orders/claim',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  async (req, res, next) => {
    try {
      const reqLog = req.log || logger;
      const { orderCodes } = claimOrdersSchema.parse(req.body);
      const uniqueCodes = [...new Set(orderCodes)];

      const { data: claimed, error } = await supabase
        .from('orders')
        .update({ customer_id: req.user.id })
        .eq('tenant_id', req.tenant.id)
        .is('customer_id', null)
        .in('order_code', uniqueCodes)
        .select('order_code');

      if (error) {
        return next(error);
      }

      const claimedRows = claimed || [];

      reqLog.info(
        {
          tenantId: req.tenant.id,
          customerId: req.user.id,
          claimedCount: claimedRows.length
        },
        'Guest orders claimed by customer'
      );

      return res.status(200).json({
        claimedCount: claimedRows.length,
        claimedOrderCodes: claimedRows.map((o) => o.order_code)
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
