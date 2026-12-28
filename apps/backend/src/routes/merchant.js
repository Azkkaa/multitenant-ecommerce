import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { createSnapTransaction } from '../lib/midtrans.js';
import { logger } from '../lib/logger.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { strictLimiter } from '../middleware/security.js';

const router = Router();

router.use(authenticate, requireRole('merchant'));

const subscribeSchema = z
  .object({
    planId: z.string().uuid('Invalid subscription plan ID'),
    billingCycle: z.enum(['monthly', 'yearly'], {
      errorMap: () => ({ message: 'Billing cycle must be monthly or yearly' })
    })
  })
  .strict();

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

export default router;
