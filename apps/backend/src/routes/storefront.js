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
    shippingMethodId: z.string().uuid('Please select a valid shipping method'),
    paymentMethod: z.enum(['QRIS', 'EWALLET', 'BANK_TRANSFER'], {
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

const guestOrderLookupSchema = z
  .object({
    orderCodes: z
      .array(z.string().trim().min(4, 'Invalid order code').max(40, 'Invalid order code'))
      .min(1, 'At least one order code is required')
      .max(20, 'Maximum 20 order codes per request')
  })
  .strict();

const trackOrderCodeSchema = z
  .string()
  .trim()
  .min(4, 'Invalid order code format')
  .max(40, 'Invalid order code format')
  .regex(/^[A-Za-z0-9-]+$/, 'Invalid order code format')
  .transform((val) => val.toUpperCase());

const productsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
  category: z.string().trim().max(60).optional(),
  search: z.string().trim().max(80).optional()
});

function sanitizePostgrestSearch(input) {
  if (!input || typeof input !== 'string') return '';
  return input.replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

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
 * Public configuration endpoint for tenant storefronts, including strictly verified merchant contact info.
 */
router.get('/config', tenantResolver, async (req, res, next) => {
  try {
    const [productsResult, merchantResult] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, description, price, image_url, category, stock')
        .eq('tenant_id', req.tenant.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false }),
      req.tenant.owner_id
        ? supabase
            .from('profile_merchant')
            .select('email, phone, email_verified, phone_verified')
            .eq('id', req.tenant.owner_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null })
    ]);

    if (productsResult.error) {
      return next(productsResult.error);
    }

    if (merchantResult.error) {
      return next(merchantResult.error);
    }

    const merchant = merchantResult.data || null;
    const contact = {
      email: merchant?.email_verified ? merchant.email : null,
      phone: merchant?.phone_verified ? merchant.phone : null
    };

    return res.json({
      store: {
        id: req.tenant.id,
        storeName: req.tenant.store_name,
        storeAddress: req.tenant.store_address || null,
        themeColor: req.tenant.theme_color,
        logoUrl: req.tenant.logo_url,
        description: req.tenant.description,
        contact
      },
      storeAddress: req.tenant.store_address || null,
      contact,
      products: productsResult.data || []
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/storefront/products
 * Paginated, filterable public product catalog for the resolved tenant storefront.
 */
router.get('/products', tenantResolver, async (req, res, next) => {
  try {
    const { page, limit, category, search } = productsQuerySchema.parse(req.query);
    const offset = (page - 1) * limit;
    const normalizedCategory =
      category && category.toLowerCase() !== 'all' ? category : null;
    const safeSearch = sanitizePostgrestSearch(search);

    let productsQuery = supabase
      .from('products')
      .select('id, name, description, price, image_url, category, stock, created_at', {
        count: 'exact'
      })
      .eq('tenant_id', req.tenant.id)
      .eq('is_active', true);

    if (normalizedCategory) {
      productsQuery = productsQuery.eq('category', normalizedCategory);
    }

    if (safeSearch) {
      productsQuery = productsQuery.or(
        `name.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`
      );
    }

    const [productsResult, categoriesResult] = await Promise.all([
      productsQuery
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1),
      supabase
        .from('products')
        .select('category')
        .eq('tenant_id', req.tenant.id)
        .eq('is_active', true)
    ]);

    if (productsResult.error) {
      return next(productsResult.error);
    }

    if (categoriesResult.error) {
      return next(categoriesResult.error);
    }

    const total = productsResult.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const categories = [
      ...new Set(
        (categoriesResult.data || [])
          .map((row) => (typeof row.category === 'string' ? row.category.trim() : ''))
          .filter(Boolean)
      )
    ].sort((a, b) => a.localeCompare(b));

    return res.status(200).json({
      data: productsResult.data || [],
      categories,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/storefront/shipping-methods
 * Public active shipping methods for the resolved tenant storefront.
 */
router.get('/shipping-methods', tenantResolver, async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('tenant_shipping_methods')
      .select('id, name, description, cost, estimated_days')
      .eq('tenant_id', req.tenant.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('cost', { ascending: true });

    if (error) {
      return next(error);
    }

    return res.status(200).json({ data: data || [] });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/orders/guest-lookup
 * Public tenant-scoped lookup for unclaimed guest orders by order codes stored locally.
 * Returns only non-PII status and payment fields.
 */
router.post('/orders/guest-lookup', strictLimiter, tenantResolver, async (req, res, next) => {
  try {
    const { orderCodes } = guestOrderLookupSchema.parse(req.body);
    const uniqueCodes = [...new Set(orderCodes)];

    const { data, error } = await supabase
      .from('orders')
      .select(
        'id, order_code, status, payment_status, payment_method, courier, shipping_cost, total_amount, snap_token, snap_redirect_url, created_at, paid_at'
      )
      .eq('tenant_id', req.tenant.id)
      .is('customer_id', null)
      .in('order_code', uniqueCodes)
      .order('created_at', { ascending: false });

    if (error) {
      return next(error);
    }

    return res.status(200).json({ data: data || [] });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/storefront/orders/track/:orderCode
 * Public, tenant-scoped order tracking endpoint restricted strictly to guest orders (customer_id IS NULL).
 * Returns strictly non-PII tracking data.
 */
router.get('/orders/track/:orderCode', strictLimiter, tenantResolver, async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const orderCode = trackOrderCodeSchema.parse(req.params.orderCode);

    const { data: order, error } = await supabase
      .from('orders')
      .select(
        'order_code, status, payment_status, payment_method, courier, shipping_cost, total_amount, snap_token, snap_redirect_url, created_at, paid_at, order_items ( quantity, unit_price, total_price, products ( name ) )'
      )
      .eq('tenant_id', req.tenant.id)
      .is('customer_id', null)
      .eq('order_code', orderCode)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!order) {
      return res.status(404).json({
        error: 'Pesanan tidak ditemukan.',
        code: 'ORDER_NOT_FOUND'
      });
    }

    const isPending = order.status === 'pending';
    const rawItems = Array.isArray(order.order_items) ? order.order_items : [];
    const items = rawItems.map((item) => {
      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.unit_price) || 0;
      const subtotal =
        item.total_price !== undefined && item.total_price !== null
          ? Number(item.total_price)
          : quantity * unitPrice;

      return {
        productName: item.products?.name || 'Storefront Item',
        quantity,
        unitPrice,
        subtotal
      };
    });

    const trackingData = {
      orderCode: order.order_code,
      status: order.status,
      paymentStatus: order.payment_status,
      paymentMethod: order.payment_method,
      courier: order.courier,
      shippingCost: Number(order.shipping_cost) || 0,
      totalAmount: Number(order.total_amount) || 0,
      createdAt: order.created_at,
      paidAt: order.paid_at || null,
      snapToken: isPending ? order.snap_token || null : null,
      snapRedirectUrl: isPending ? order.snap_redirect_url || null : null,
      items
    };

    reqLog.info(
      { tenantId: req.tenant.id, orderCode: order.order_code, status: order.status },
      'Public order tracking lookup'
    );

    return res.status(200).json({ data: trackingData });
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
      const {
        customerName,
        customerWhatsapp,
        shippingAddress,
        shippingMethodId,
        paymentMethod,
        items
      } = validatedData;

      // Authoritative database lookup for selected shipping method scoped to active tenant
      const { data: shippingMethod, error: shippingError } = await supabase
        .from('tenant_shipping_methods')
        .select('id, name, cost')
        .eq('id', shippingMethodId)
        .eq('tenant_id', req.tenant.id)
        .eq('is_active', true)
        .maybeSingle();

      if (shippingError) {
        return next(shippingError);
      }

      if (!shippingMethod) {
        return res.status(400).json({
          error: 'Selected shipping method is unavailable.',
          code: 'INVALID_SHIPPING_METHOD'
        });
      }

      const courierName = shippingMethod.name.slice(0, 30);
      const shippingCost = Number(shippingMethod.cost);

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
        p_courier: courierName,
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
