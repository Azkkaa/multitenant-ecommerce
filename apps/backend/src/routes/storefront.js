import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { createSnapTransaction } from '../lib/midtrans.js';
import { logger } from '../lib/logger.js';
import { tenantResolver } from '../middleware/tenantResolver.js';
import { optionalAuthenticate } from '../middleware/optionalAuthenticate.js';
import { strictLimiter, guestCheckoutLimiter } from '../middleware/security.js';

const router = Router();

// Guest checkout transaction restrictions
const GUEST_MAX_TOTAL_AMOUNT = 300000; // IDR 300,000
const GUEST_MAX_TOTAL_ITEMS = 3;

// Courier flat shipping rates (in IDR)
const COURIER_RATES = {
  JNE: 18000,
  JNT: 19000,
  SICEPAT: 17000,
  INSTANT: 35000
};

/**
 * Validation schema for storefront checkout
 */
const checkoutSchema = z
  .object({
    customerName: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name cannot exceed 100 characters'),
    customerWhatsapp: z
      .string()
      .regex(/^(\+62|62|0)8[1-9][0-9]{6,10}$/, 'Invalid Indonesian WhatsApp phone number format'),
    shippingAddress: z
      .string()
      .min(10, 'Delivery address must be at least 10 characters')
      .max(500, 'Delivery address cannot exceed 500 characters'),
    courier: z.enum(['JNE', 'JNT', 'SICEPAT', 'INSTANT'], {
      errorMap: () => ({ message: 'Invalid courier selection' })
    }),
    paymentMethod: z.enum(['COD', 'BANK_TRANSFER', 'QRIS'], {
      errorMap: () => ({ message: 'Invalid payment method selection' })
    }),
    items: z
      .array(
        z
          .object({
            productId: z.string().uuid('Invalid product ID format'),
            quantity: z
              .number()
              .int()
              .min(1, 'Quantity must be at least 1')
              .max(100, 'Max 100 units per item')
          })
          .strict()
      )
      .min(1, 'Cart cannot be empty')
      .max(50, 'Max 50 distinct items per order')
  })
  .strict();

/**
 * Parse PostgreSQL P0001 message formatted as `INSUFFICIENT_STOCK:<name>:<available>`
 */
function parseInsufficientStockMessage(message) {
  const raw = String(message || '');
  const prefix = 'INSUFFICIENT_STOCK:';
  if (!raw.startsWith(prefix)) {
    return { productName: 'requested product', availableStock: '0' };
  }

  const rest = raw.slice(prefix.length);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon === -1) {
    return { productName: rest || 'requested product', availableStock: '0' };
  }

  return {
    productName: rest.slice(0, lastColon) || 'requested product',
    availableStock: rest.slice(lastColon + 1) || '0'
  };
}

/**
 * GET /api/storefront/config
 * Public configuration endpoint for tenant storefronts
 */
router.get('/config', tenantResolver, async (req, res, next) => {
  try {
    const { data: products, error } = await supabase
      .from('products')
      .select('id, name, description, price, image_url, category, stock')
      .eq('tenant_id', req.tenant.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      return next(error);
    }

    return res.json({
      store: {
        id: req.tenant.id,
        storeName: req.tenant.store_name,
        themeColor: req.tenant.theme_color,
        logoUrl: req.tenant.logo_url,
        description: req.tenant.description
      },
      products: products || []
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/checkout
 * Zero-trust atomic storefront checkout powered by PostgreSQL RPC `create_atomic_checkout`.
 */
router.post(
  '/checkout',
  strictLimiter,
  tenantResolver,
  optionalAuthenticate,
  guestCheckoutLimiter,
  async (req, res, next) => {
    try {
      const reqLog = req.log || logger;
      const validatedData = checkoutSchema.parse(req.body);
      const { customerName, customerWhatsapp, shippingAddress, courier, paymentMethod, items } =
        validatedData;

      // Rule A: Block Cash on Delivery (COD) for unauthenticated guests
      if (!req.user && paymentMethod === 'COD') {
        reqLog.warn(
          { tenantId: req.tenant.id, ip: req.ip, code: 'AUTH_REQUIRED_FOR_COD' },
          'Blocked unauthenticated guest COD checkout attempt'
        );
        return res.status(401).json({
          error: 'Please sign in to your customer account to use Cash on Delivery (COD).',
          code: 'AUTH_REQUIRED_FOR_COD'
        });
      }

      // Rule A2: Zero-Trust real-time verification check for authenticated COD checkouts
      if (paymentMethod === 'COD' && req.user) {
        const { data: profile, error: profileError } = await supabase
          .from('profile_user')
          .select('email_verified, phone_verified, phone')
          .eq('id', req.user.id)
          .eq('tenant_id', req.tenant.id)
          .maybeSingle();

        if (profileError) {
          return next(profileError);
        }

        if (!profile) {
          return res.status(403).json({
            error: 'Customer account not found for this store.',
            code: 'ACCOUNT_NOT_FOUND'
          });
        }

        const missing = [];
        if (!Boolean(profile.email_verified)) {
          missing.push('email');
        }
        if (!Boolean(profile.phone_verified)) {
          missing.push('phone');
        }

        if (missing.length > 0) {
          reqLog.warn(
            { tenantId: req.tenant.id, customerId: req.user.id, missing },
            'COD checkout blocked: unverified customer account'
          );
          return res.status(403).json({
            error:
              'Email and WhatsApp phone verification are required to use Cash on Delivery (COD).',
            code: 'VERIFICATION_REQUIRED_FOR_COD',
            missing
          });
        }
      }

      const shippingCost = COURIER_RATES[courier];

      // Generate readable, unique order tracking code
      const orderCode = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .substring(2, 6)
        .toUpperCase()}`;

      // Execute atomic checkout transaction (row-locked stock check, decrement, order + items insert)
      const { data: rpcData, error: rpcError } = await supabase.rpc('create_atomic_checkout', {
        p_tenant_id: req.tenant.id,
        p_customer_id: req.user?.id || null,
        p_order_code: orderCode,
        p_customer_name: customerName,
        p_customer_whatsapp: customerWhatsapp,
        p_shipping_address: shippingAddress,
        p_courier: courier,
        p_shipping_cost: shippingCost,
        p_payment_method: paymentMethod,
        p_items: items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
        p_guest_max_amount: GUEST_MAX_TOTAL_AMOUNT,
        p_guest_max_items: GUEST_MAX_TOTAL_ITEMS
      });

      if (rpcError) {
        if (rpcError.code === 'P0001') {
          const { productName, availableStock } = parseInsufficientStockMessage(rpcError.message);
          return res.status(409).json({
            error: `Insufficient stock for ${productName} (available: ${availableStock}).`,
            code: 'INSUFFICIENT_STOCK'
          });
        }

        if (rpcError.code === 'P0002') {
          return res.status(404).json({
            error: 'One or more products are unavailable or no longer active.',
            code: 'PRODUCT_NOT_FOUND'
          });
        }

        if (rpcError.code === 'P0003') {
          reqLog.warn(
            {
              tenantId: req.tenant.id,
              ip: req.ip,
              code: 'GUEST_LIMIT_EXCEEDED'
            },
            'Blocked unauthenticated guest checkout exceeding order cap'
          );
          return res.status(403).json({
            error:
              'Guest checkout is limited to 3 items and Rp 300.000. Please sign in to place larger orders.',
            code: 'GUEST_LIMIT_EXCEEDED'
          });
        }

        if (rpcError.code === 'P0004') {
          return res.status(400).json({
            error: 'Invalid cart items.',
            code: 'INVALID_CART'
          });
        }

        return next(rpcError);
      }

      const data = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!data) {
        return next(new Error('Atomic checkout RPC returned empty result'));
      }

      if (paymentMethod === 'COD') {
        reqLog.info(
          {
            tenantId: req.tenant.id,
            orderId: data.id,
            orderCode: data.order_code,
            totalAmount: data.total_amount,
            paymentMethod: data.payment_method,
            paymentStatus: 'unpaid'
          },
          'Atomic checkout completed'
        );

        return res.status(201).json({
          orderCode: data.order_code,
          totalAmount: data.total_amount,
          status: data.status,
          paymentMethod: data.payment_method,
          paymentStatus: 'unpaid',
          snapToken: null,
          snapRedirectUrl: null
        });
      }

      let snapToken;
      let snapRedirectUrl;
      try {
        const snapResult = await createSnapTransaction({
          orderCode: data.order_code,
          grossAmount: data.total_amount,
          customerName,
          customerPhone: customerWhatsapp,
          customerEmail: req.user?.email,
          paymentMethod
        });
        snapToken = snapResult.snapToken;
        snapRedirectUrl = snapResult.snapRedirectUrl;
      } catch (midtransErr) {
        reqLog.error(
          {
            err: midtransErr,
            tenantId: req.tenant.id,
            orderId: data.id,
            orderCode: data.order_code,
            paymentMethod
          },
          'Failed to initialize Midtrans Snap transaction'
        );
        return res.status(502).json({
          error: 'Unable to initialize payment gateway. Please try again.',
          code: 'PAYMENT_GATEWAY_ERROR'
        });
      }

      const { error: snapUpdateError } = await supabase
        .from('orders')
        .update({
          payment_status: 'pending',
          snap_token: snapToken,
          snap_redirect_url: snapRedirectUrl
        })
        .eq('id', data.id)
        .eq('tenant_id', req.tenant.id);

      if (snapUpdateError) {
        return next(snapUpdateError);
      }

      reqLog.info(
        {
          tenantId: req.tenant.id,
          orderId: data.id,
          orderCode: data.order_code,
          totalAmount: data.total_amount,
          paymentMethod: data.payment_method,
          paymentStatus: 'pending'
        },
        'Atomic checkout completed with Midtrans Snap'
      );

      return res.status(201).json({
        orderCode: data.order_code,
        totalAmount: data.total_amount,
        status: data.status,
        paymentMethod: data.payment_method,
        paymentStatus: 'pending',
        snapToken,
        snapRedirectUrl
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
