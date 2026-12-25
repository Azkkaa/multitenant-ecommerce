import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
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
 * Zero-trust storefront checkout endpoint
 */
router.post(
  '/checkout',
  strictLimiter,
  tenantResolver,
  optionalAuthenticate,
  guestCheckoutLimiter,
  async (req, res, next) => {
    try {
      const validatedData = checkoutSchema.parse(req.body);
      const { customerName, customerWhatsapp, shippingAddress, courier, paymentMethod, items } =
        validatedData;

      // Rule A: Block Cash on Delivery (COD) for unauthenticated guests
      if (!req.user && paymentMethod === 'COD') {
        req.log?.warn(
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
          req.log?.warn(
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

      // Consolidate duplicate product entries if submitted
      const consolidatedMap = new Map();
      let totalQty = 0;
      for (const item of items) {
        const current = consolidatedMap.get(item.productId) || 0;
        consolidatedMap.set(item.productId, current + item.quantity);
        totalQty += item.quantity;
      }

      const uniqueProductIds = Array.from(consolidatedMap.keys());

      // ZERO-TRUST PRICE & STOCK VERIFICATION:
      // Fetch authoritative product records strictly scoped to this tenant
      const { data: dbProducts, error: prodError } = await supabase
        .from('products')
        .select('id, name, price, stock, is_active')
        .in('id', uniqueProductIds)
        .eq('tenant_id', req.tenant.id)
        .eq('is_active', true);

      if (prodError) {
        return next(prodError);
      }

      if (!dbProducts || dbProducts.length !== uniqueProductIds.length) {
        return res.status(400).json({
          error: 'One or more items in your cart are invalid or no longer available'
        });
      }

      const dbProductMap = new Map(dbProducts.map((p) => [p.id, p]));

      // Check stock sufficiency and compute server-side subtotal
      let subtotal = 0;
      for (const [productId, quantity] of consolidatedMap.entries()) {
        const product = dbProductMap.get(productId);

        if (product.stock < quantity) {
          return res.status(400).json({
            error: `Insufficient stock for product "${product.name}". Available: ${product.stock}`
          });
        }

        subtotal += Number(product.price) * quantity;
      }

      const shippingCost = COURIER_RATES[courier];
      const totalAmount = subtotal + shippingCost;

      // Rule B: Enforce guest checkout quantity and value cap
      if (!req.user && (totalAmount > GUEST_MAX_TOTAL_AMOUNT || totalQty > GUEST_MAX_TOTAL_ITEMS)) {
        req.log?.warn(
          {
            tenantId: req.tenant.id,
            ip: req.ip,
            totalAmount,
            totalQty,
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

    // Generate readable, unique order tracking code
    const orderCode = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;

    // Insert order record
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .insert({
        tenant_id: req.tenant.id,
        customer_id: req.user?.id || null,
        order_code: orderCode,
        customer_name: customerName,
        customer_whatsapp: customerWhatsapp,
        shipping_address: shippingAddress,
        courier: courier,
        payment_method: paymentMethod,
        shipping_cost: shippingCost,
        subtotal: subtotal,
        total_amount: totalAmount,
        status: 'pending'
      })
      .select('id, order_code, total_amount, status, payment_method')
      .single();

    if (orderErr) {
      return next(orderErr);
    }

    // Insert order line items with authoritative prices
    const orderItemsRows = Array.from(consolidatedMap.entries()).map(([productId, quantity]) => {
      const product = dbProductMap.get(productId);
      return {
        order_id: order.id,
        product_id: productId,
        quantity: quantity,
        unit_price: product.price,
        total_price: Number(product.price) * quantity
      };
    });

    const { error: itemsErr } = await supabase.from('order_items').insert(orderItemsRows);
    if (itemsErr) {
      return next(itemsErr);
    }

    // Decrement product stock
    for (const [productId, quantity] of consolidatedMap.entries()) {
      const product = dbProductMap.get(productId);
      await supabase
        .from('products')
        .update({ stock: product.stock - quantity })
        .eq('id', productId)
        .eq('tenant_id', req.tenant.id);
    }

    return res.status(201).json({
      orderCode: order.order_code,
      totalAmount: order.total_amount,
      status: order.status,
      paymentMethod: order.payment_method
    });
  } catch (err) {
    next(err);
  }
});

export default router;
