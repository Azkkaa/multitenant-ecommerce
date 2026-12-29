import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { sha256 } from '../lib/jwt.js';
import { createSnapTransaction } from '../lib/midtrans.js';
import { sendWhatsAppOtp, isWhatsAppConnected } from '../lib/baileys.js';
import { logger } from '../lib/logger.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { strictLimiter, authLimiter, sanitizeString } from '../middleware/security.js';

const router = Router();

router.use(authenticate, requireRole('merchant'));

const SHIPPING_METHOD_COLUMNS =
  'id, tenant_id, name, description, cost, estimated_days, is_active, sort_order, created_at, updated_at';
const MERCHANT_PROFILE_COLUMNS =
  'id, email, full_name, phone, email_verified, phone_verified, created_at';
const TENANT_PROFILE_COLUMNS = 'id, store_name, store_address';

const PHONE_OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const uuidSchema = z.string().uuid('Invalid shipping method ID format');

const subscribeSchema = z
  .object({
    planId: z.string().uuid('Invalid subscription plan ID'),
    billingCycle: z.enum(['monthly', 'yearly'], {
      errorMap: () => ({ message: 'Billing cycle must be monthly or yearly' })
    })
  })
  .strict();

const optionalNullableString = (maxLen, label) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const cleaned = sanitizeString(val);
      return cleaned === '' ? null : cleaned;
    })
    .pipe(
      z
        .string()
        .max(maxLen, `${label} cannot exceed ${maxLen} characters`)
        .nullable()
        .optional()
    );

const createShippingMethodSchema = z
  .object({
    name: z
      .string()
      .transform((val) => sanitizeString(val))
      .pipe(
        z
          .string()
          .min(2, 'Shipping method name must be at least 2 characters')
          .max(80, 'Shipping method name cannot exceed 80 characters')
      ),
    description: optionalNullableString(200, 'Description'),
    cost: z.coerce
      .number()
      .int('Shipping cost must be an integer')
      .min(0, 'Shipping cost cannot be negative')
      .max(100000000, 'Shipping cost is too high'),
    estimatedDays: optionalNullableString(50, 'Estimated days'),
    isActive: z.boolean().optional().default(true),
    sortOrder: z.coerce
      .number()
      .int('Sort order must be an integer')
      .min(0, 'Sort order cannot be negative')
      .max(999, 'Sort order cannot exceed 999')
      .optional()
      .default(0)
  })
  .strict();

const updateShippingMethodSchema = z
  .object({
    name: z
      .string()
      .transform((val) => sanitizeString(val))
      .pipe(
        z
          .string()
          .min(2, 'Shipping method name must be at least 2 characters')
          .max(80, 'Shipping method name cannot exceed 80 characters')
      )
      .optional(),
    description: optionalNullableString(200, 'Description'),
    cost: z.coerce
      .number()
      .int('Shipping cost must be an integer')
      .min(0, 'Shipping cost cannot be negative')
      .max(100000000, 'Shipping cost is too high')
      .optional(),
    estimatedDays: optionalNullableString(50, 'Estimated days'),
    isActive: z.boolean().optional(),
    sortOrder: z.coerce
      .number()
      .int('Sort order must be an integer')
      .min(0, 'Sort order cannot be negative')
      .max(999, 'Sort order cannot exceed 999')
      .optional()
  })
  .strict();

async function resolveMerchantTenantId(userId) {
  const { data: tenant, error } = await supabase
    .from('tenants')
    .select('id')
    .eq('owner_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return tenant?.id || null;
}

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
      .optional(),
    storeAddress: optionalNullableString(500, 'Store address')
  })
  .strict();

const sendPhoneOtpSchema = z
  .object({
    phone: z.string().trim().min(8, 'Phone number is too short').max(20, 'Phone number is too long')
  })
  .strict();

const verifyPhoneOtpSchema = z
  .object({
    phone: z.string().trim().min(8, 'Phone number is too short').max(20, 'Phone number is too long'),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code')
  })
  .strict();

function normalizeIndonesianPhone(input) {
  if (typeof input !== 'string') return null;
  let cleaned = input.replace(/[\s-]/g, '');

  if (cleaned.startsWith('+62')) {
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('08')) {
    cleaned = `62${cleaned.slice(1)}`;
  }

  if (!/^628\d{8,12}$/.test(cleaned)) {
    return null;
  }

  return cleaned;
}

function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length !== hexB.length) return false;
  try {
    const bufA = Buffer.from(hexA, 'hex');
    const bufB = Buffer.from(hexB, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * GET /api/merchant/profile
 * Returns the authenticated merchant's profile and store address metadata.
 */
router.get('/profile', async (req, res, next) => {
  try {
    const [merchantResult, tenantResult] = await Promise.all([
      supabase
        .from('profile_merchant')
        .select(MERCHANT_PROFILE_COLUMNS)
        .eq('id', req.user.id)
        .maybeSingle(),
      supabase
        .from('tenants')
        .select(TENANT_PROFILE_COLUMNS)
        .eq('owner_id', req.user.id)
        .maybeSingle()
    ]);

    if (merchantResult.error) {
      return next(merchantResult.error);
    }

    if (tenantResult.error) {
      return next(tenantResult.error);
    }

    if (!merchantResult.data) {
      return res.status(404).json({ error: 'Merchant profile not found.' });
    }

    return res.status(200).json({
      data: {
        merchant: merchantResult.data,
        tenant: tenantResult.data || null
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/merchant/profile
 * Updates merchant full_name and/or tenant store_address.
 */
router.patch('/profile', async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const { fullName, storeAddress } = updateProfileSchema.parse(req.body);

    if (fullName === undefined && storeAddress === undefined) {
      return res.status(400).json({ error: 'No valid fields provided for update' });
    }

    const merchantPromise =
      fullName !== undefined
        ? supabase
            .from('profile_merchant')
            .update({ full_name: fullName })
            .eq('id', req.user.id)
            .select(MERCHANT_PROFILE_COLUMNS)
            .maybeSingle()
        : supabase
            .from('profile_merchant')
            .select(MERCHANT_PROFILE_COLUMNS)
            .eq('id', req.user.id)
            .maybeSingle();

    const tenantPromise =
      storeAddress !== undefined
        ? supabase
            .from('tenants')
            .update({ store_address: storeAddress })
            .eq('owner_id', req.user.id)
            .select(TENANT_PROFILE_COLUMNS)
            .maybeSingle()
        : supabase
            .from('tenants')
            .select(TENANT_PROFILE_COLUMNS)
            .eq('owner_id', req.user.id)
            .maybeSingle();

    const [merchantResult, tenantResult] = await Promise.all([merchantPromise, tenantPromise]);

    if (merchantResult.error) {
      return next(merchantResult.error);
    }

    if (tenantResult.error) {
      return next(tenantResult.error);
    }

    if (!merchantResult.data) {
      return res.status(404).json({ error: 'Merchant profile not found.' });
    }

    reqLog.info(
      { merchantId: req.user.id, tenantId: tenantResult.data?.id || null },
      'Merchant profile updated'
    );

    return res.status(200).json({
      data: {
        merchant: merchantResult.data,
        tenant: tenantResult.data || null
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/merchant/profile/phone/send-otp
 * Generates a 6-digit WhatsApp OTP (10 min expiry) and dispatches it via Baileys.
 */
router.post('/profile/phone/send-otp', authLimiter, async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const { phone } = sendPhoneOtpSchema.parse(req.body);
    const normalizedPhone = normalizeIndonesianPhone(phone);

    if (!normalizedPhone) {
      return res.status(400).json({
        error: 'Format nomor WhatsApp Indonesia tidak valid (gunakan 08xxx, +628xxx, atau 628xxx).'
      });
    }

    const { data: latestToken, error: cooldownError } = await supabase
      .from('verification_tokens')
      .select('created_at')
      .eq('account_id', req.user.id)
      .eq('account_role', 'merchant')
      .eq('type', 'phone')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cooldownError) {
      return next(cooldownError);
    }

    if (latestToken?.created_at) {
      const elapsedMs = Date.now() - new Date(latestToken.created_at).getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        return res.status(429).json({
          error: 'Tunggu 60 detik sebelum meminta kode OTP baru.'
        });
      }
    }

    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const tokenHash = sha256(otpCode);
    const expiresAt = new Date(Date.now() + PHONE_OTP_TTL_MS).toISOString();

    const { error: insertError } = await supabase.from('verification_tokens').insert({
      account_id: req.user.id,
      account_role: 'merchant',
      type: 'phone',
      target: normalizedPhone,
      token_hash: tokenHash,
      attempts: 0,
      expires_at: expiresAt
    });

    if (insertError) {
      return next(insertError);
    }

    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('store_name')
      .eq('owner_id', req.user.id)
      .maybeSingle();

    if (tenantError) {
      return next(tenantError);
    }

    if (!isWhatsAppConnected()) {
      reqLog.warn(
        { merchantId: req.user.id },
        'WhatsApp OTP service is not connected; cannot dispatch merchant phone OTP'
      );
      return res.status(503).json({
        error: 'Layanan WhatsApp OTP sedang tidak terhubung. Silakan coba lagi nanti.',
        code: 'WHATSAPP_UNAVAILABLE'
      });
    }

    try {
      await sendWhatsAppOtp(normalizedPhone, otpCode, tenant?.store_name || 'Merchant Portal');
    } catch (waErr) {
      reqLog.error({ err: waErr, merchantId: req.user.id }, 'Failed to send merchant WhatsApp OTP');
      return res.status(503).json({
        error: 'Gagal mengirim kode OTP via WhatsApp. Silakan coba lagi nanti.',
        code: 'WHATSAPP_UNAVAILABLE'
      });
    }

    reqLog.info({ merchantId: req.user.id }, 'Merchant profile phone OTP sent');

    return res.status(200).json({
      message: 'Kode OTP telah dikirim ke WhatsApp Anda.',
      phone: normalizedPhone
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/merchant/profile/phone/verify-otp
 * Verifies the merchant's 6-digit WhatsApp OTP and marks profile_merchant.phone_verified = true.
 */
router.post('/profile/phone/verify-otp', authLimiter, async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const { phone, otp } = verifyPhoneOtpSchema.parse(req.body);
    const normalizedPhone = normalizeIndonesianPhone(phone);

    if (!normalizedPhone) {
      return res.status(400).json({
        error: 'Format nomor WhatsApp Indonesia tidak valid.'
      });
    }

    const nowIso = new Date().toISOString();

    const { data: tokenRow, error: lookupError } = await supabase
      .from('verification_tokens')
      .select('id, target, token_hash, attempts')
      .eq('account_id', req.user.id)
      .eq('account_role', 'merchant')
      .eq('type', 'phone')
      .eq('target', normalizedPhone)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!tokenRow) {
      return res.status(400).json({
        error: 'Kode OTP tidak ditemukan atau sudah kedaluwarsa. Silakan minta kode baru.'
      });
    }

    const currentAttempts = Number(tokenRow.attempts) || 0;
    if (currentAttempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({
        error: 'Terlalu banyak percobaan salah. Silakan minta kode OTP baru.'
      });
    }

    const isValid = timingSafeHexEqual(sha256(otp), tokenRow.token_hash);

    if (!isValid) {
      const { error: incError } = await supabase
        .from('verification_tokens')
        .update({ attempts: currentAttempts + 1 })
        .eq('id', tokenRow.id);

      if (incError) {
        return next(incError);
      }

      return res.status(400).json({ error: 'Kode OTP tidak valid.' });
    }

    const { error: markUsedError } = await supabase
      .from('verification_tokens')
      .update({ used_at: nowIso })
      .eq('id', tokenRow.id);

    if (markUsedError) {
      return next(markUsedError);
    }

    const { error: updateMerchantError } = await supabase
      .from('profile_merchant')
      .update({
        phone: normalizedPhone,
        phone_verified: true
      })
      .eq('id', req.user.id);

    if (updateMerchantError) {
      return next(updateMerchantError);
    }

    reqLog.info({ merchantId: req.user.id }, 'Merchant profile phone verified');

    return res.status(200).json({
      verified: true,
      phone: normalizedPhone
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/merchant/billing
 * Returns the authenticated merchant's tenant subscription state, active plans,
 * and the 20 most recent subscription invoices.
 */
router.get('/billing', async (req, res, next) => {
  try {
    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select(
        'id, store_name, subdomain, subscription_status, plan_id, subscription_expires_at, subscription_plans ( id, code, name, description, price_monthly, price_yearly, max_products, allow_custom_domain, features )'
      )
      .eq('owner_id', req.user.id)
      .maybeSingle();

    if (tenantError) {
      return next(tenantError);
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    const [plansResult, invoicesResult] = await Promise.all([
      supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('subscription_invoices')
        .select(
          'id, tenant_id, plan_id, invoice_code, billing_cycle, amount, status, snap_token, snap_redirect_url, payment_gateway_ref, paid_at, period_start, period_end, created_at, subscription_plans ( code, name )'
        )
        .eq('tenant_id', tenant.id)
        .order('created_at', { ascending: false })
        .limit(20)
    ]);

    if (plansResult.error) {
      return next(plansResult.error);
    }

    if (invoicesResult.error) {
      return next(invoicesResult.error);
    }

    return res.status(200).json({
      data: {
        tenant,
        plans: plansResult.data || [],
        invoices: invoicesResult.data || []
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/merchant/billing/subscribe
 * Creates a Midtrans Snap subscription invoice (`SUB-*`) for the authenticated merchant.
 */
router.post('/billing/subscribe', strictLimiter, async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const { planId, billingCycle } = subscribeSchema.parse(req.body);

    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('id, store_name, subscription_status')
      .eq('owner_id', req.user.id)
      .maybeSingle();

    if (tenantError) {
      return next(tenantError);
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    if (tenant.subscription_status === 'suspended') {
      return res.status(403).json({
        error: 'Your storefront is suspended. Please contact platform support.',
        code: 'STORE_SUSPENDED'
      });
    }

    const { data: plan, error: planError } = await supabase
      .from('subscription_plans')
      .select('id, code, name, price_monthly, price_yearly')
      .eq('id', planId)
      .eq('is_active', true)
      .maybeSingle();

    if (planError) {
      return next(planError);
    }

    if (!plan) {
      return res.status(404).json({ error: 'Subscription plan not found or inactive.' });
    }

    const amount =
      billingCycle === 'yearly' ? Number(plan.price_yearly) : Number(plan.price_monthly);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        error: 'Selected plan requires a paid subscription tier to activate via Midtrans.',
        code: 'PAID_PLAN_REQUIRED'
      });
    }

    const { data: merchant, error: merchantError } = await supabase
      .from('profile_merchant')
      .select('full_name, email, phone')
      .eq('id', req.user.id)
      .maybeSingle();

    if (merchantError) {
      return next(merchantError);
    }

    const invoiceCode = `SUB-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    let snapToken;
    let snapRedirectUrl;
    try {
      const snapResult = await createSnapTransaction({
        orderCode: invoiceCode,
        grossAmount: amount,
        customerName: merchant?.full_name || req.user.fullName || tenant.store_name || 'Merchant',
        customerPhone: merchant?.phone || req.user.phone || '080000000000',
        customerEmail: merchant?.email || req.user.email,
        paymentMethod: 'ALL'
      });
      snapToken = snapResult.snapToken;
      snapRedirectUrl = snapResult.snapRedirectUrl;
    } catch (midtransErr) {
      reqLog.error(
        {
          err: midtransErr,
          tenantId: tenant.id,
          planId: plan.id,
          billingCycle,
          invoiceCode
        },
        'Failed to initialize Midtrans Snap subscription payment'
      );
      return res.status(502).json({
        error: 'Unable to initialize payment gateway. Please try again.',
        code: 'PAYMENT_GATEWAY_ERROR'
      });
    }

    const { data: invoice, error: insertError } = await supabase
      .from('subscription_invoices')
      .insert({
        tenant_id: tenant.id,
        plan_id: plan.id,
        invoice_code: invoiceCode,
        billing_cycle: billingCycle,
        amount,
        status: 'pending',
        snap_token: snapToken,
        snap_redirect_url: snapRedirectUrl
      })
      .select(
        'id, tenant_id, plan_id, invoice_code, billing_cycle, amount, status, snap_token, snap_redirect_url, created_at, subscription_plans ( code, name )'
      )
      .single();

    if (insertError) {
      return next(insertError);
    }

    reqLog.info(
      {
        tenantId: tenant.id,
        invoiceId: invoice.id,
        invoiceCode,
        planId: plan.id,
        billingCycle,
        amount
      },
      'Merchant subscription invoice created'
    );

    return res.status(201).json({
      data: {
        invoice,
        snapToken,
        snapRedirectUrl
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/merchant/shipping-methods
 * Lists all custom shipping methods configured for the authenticated merchant's storefront.
 */
router.get('/shipping-methods', async (req, res, next) => {
  try {
    const tenantId = await resolveMerchantTenantId(req.user.id);
    if (!tenantId) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    const { data, error } = await supabase
      .from('tenant_shipping_methods')
      .select(SHIPPING_METHOD_COLUMNS)
      .eq('tenant_id', tenantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      return next(error);
    }

    return res.status(200).json({ data: data || [] });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/merchant/shipping-methods
 * Creates a new shipping method scoped to the authenticated merchant's storefront.
 */
router.post('/shipping-methods', async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const tenantId = await resolveMerchantTenantId(req.user.id);
    if (!tenantId) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    const validated = createShippingMethodSchema.parse(req.body);

    const { data: created, error } = await supabase
      .from('tenant_shipping_methods')
      .insert({
        tenant_id: tenantId,
        name: validated.name,
        description: validated.description ?? null,
        cost: validated.cost,
        estimated_days: validated.estimatedDays ?? null,
        is_active: validated.isActive,
        sort_order: validated.sortOrder
      })
      .select(SHIPPING_METHOD_COLUMNS)
      .single();

    if (error) {
      return next(error);
    }

    reqLog.info(
      { tenantId, shippingMethodId: created.id, name: created.name, cost: created.cost },
      'Merchant shipping method created'
    );

    return res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/merchant/shipping-methods/:id
 * Updates a custom shipping method owned by the authenticated merchant's storefront.
 */
router.patch('/shipping-methods/:id', async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const methodId = uuidSchema.parse(req.params.id);
    const validated = updateShippingMethodSchema.parse(req.body);

    const tenantId = await resolveMerchantTenantId(req.user.id);
    if (!tenantId) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    const updatePayload = {};
    if (validated.name !== undefined) updatePayload.name = validated.name;
    if (validated.description !== undefined) updatePayload.description = validated.description;
    if (validated.cost !== undefined) updatePayload.cost = validated.cost;
    if (validated.estimatedDays !== undefined) updatePayload.estimated_days = validated.estimatedDays;
    if (validated.isActive !== undefined) updatePayload.is_active = validated.isActive;
    if (validated.sortOrder !== undefined) updatePayload.sort_order = validated.sortOrder;

    if (Object.keys(updatePayload).length === 0) {
      return res.status(400).json({ error: 'No valid fields provided for update' });
    }

    updatePayload.updated_at = new Date().toISOString();

    const { data: updated, error } = await supabase
      .from('tenant_shipping_methods')
      .update(updatePayload)
      .eq('id', methodId)
      .eq('tenant_id', tenantId)
      .select(SHIPPING_METHOD_COLUMNS)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!updated) {
      return res.status(404).json({ error: 'Shipping method not found.' });
    }

    reqLog.info(
      { tenantId, shippingMethodId: updated.id, name: updated.name, cost: updated.cost },
      'Merchant shipping method updated'
    );

    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/merchant/shipping-methods/:id
 * Deletes a custom shipping method owned by the authenticated merchant's storefront.
 */
router.delete('/shipping-methods/:id', async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const methodId = uuidSchema.parse(req.params.id);

    const tenantId = await resolveMerchantTenantId(req.user.id);
    if (!tenantId) {
      return res.status(404).json({ error: 'Storefront not found for this merchant account.' });
    }

    const { data: deleted, error } = await supabase
      .from('tenant_shipping_methods')
      .delete()
      .eq('id', methodId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!deleted) {
      return res.status(404).json({ error: 'Shipping method not found.' });
    }

    reqLog.info({ tenantId, shippingMethodId: methodId }, 'Merchant shipping method deleted');

    return res.status(200).json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
