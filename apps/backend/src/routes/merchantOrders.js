import express from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { logger } from '../lib/logger.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { verifyTenantOwner } from '../middleware/verifyTenantOwner.js';

const router = express.Router({ mergeParams: true });

// Protect all merchant order routes with JWT auth, merchant RBAC, and anti-IDOR ownership check
router.use(authenticate, requireRole('merchant'), verifyTenantOwner);

const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];
const PAYMENT_METHODS = ['QRIS', 'EWALLET', 'BANK_TRANSFER', 'COD'];

const ORDER_SELECT = [
  'id',
  'order_code',
  'customer_name',
  'customer_whatsapp',
  'shipping_address',
  'courier',
  'subtotal',
  'shipping_cost',
  'total_amount',
  'payment_method',
  'status',
  'created_at',
  'order_items ( id, product_id, quantity, unit_price, total_price, products ( name, image_url ) )'
].join(', ');

const orderIdSchema = z.string().uuid('Invalid order ID format');

const emptyToUndefined = (val) => (val === '' ? undefined : val);

const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.preprocess(emptyToUndefined, z.enum(ORDER_STATUSES).optional()),
  paymentMethod: z.preprocess(emptyToUndefined, z.enum(PAYMENT_METHODS).optional()),
  search: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9\s-]{1,50}$/, 'Invalid search query format')
      .optional()
  )
});

const updateOrderStatusSchema = z
  .object({
    status: z.enum(ORDER_STATUSES, {
      errorMap: () => ({ message: 'Invalid order status' })
    })
  })
  .strict();

function getAllowedNextStatuses(currentStatus, paymentMethod) {
  switch (currentStatus) {
    case 'pending':
      return paymentMethod === 'COD'
        ? ['paid', 'shipped', 'cancelled']
        : ['paid', 'cancelled'];
    case 'paid':
      return ['shipped', 'cancelled'];
    case 'shipped':
      return ['completed', 'cancelled'];
    case 'completed':
    case 'cancelled':
    default:
      return [];
  }
}

/**
 * GET /api/tenants/:tenantId/orders
 * Lists paginated incoming orders strictly scoped to the authenticated merchant's tenant.
 */
router.get('/', async (req, res, next) => {
  try {
    const { page, limit, status, paymentMethod, search } = listOrdersQuerySchema.parse(req.query);
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('orders')
      .select(ORDER_SELECT, { count: 'exact' })
      .eq('tenant_id', req.tenant.id);

    if (status) {
      query = query.eq('status', status);
    }

    if (paymentMethod) {
      query = query.eq('payment_method', paymentMethod);
    }

    if (search) {
      query = query.or(`order_code.ilike.%${search}%,customer_name.ilike.%${search}%`);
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
 * GET /api/tenants/:tenantId/orders/:orderId
 * Fetches a single order strictly scoped to the authenticated merchant's tenant.
 */
router.get('/:orderId', async (req, res, next) => {
  try {
    const orderId = orderIdSchema.parse(req.params.orderId);

    const { data, error } = await supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('id', orderId)
      .eq('tenant_id', req.tenant.id)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!data) {
      return res.status(404).json({ error: 'Order not found' });
    }

    return res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/tenants/:tenantId/orders/:orderId/status
 * Updates an order's fulfillment status subject to strict server-side transition rules.
 */
router.patch('/:orderId/status', async (req, res, next) => {
  try {
    const orderId = orderIdSchema.parse(req.params.orderId);
    const { status } = updateOrderStatusSchema.parse(req.body);

    const { data: current, error: lookupError } = await supabase
      .from('orders')
      .select('id, status, payment_method, order_code')
      .eq('id', orderId)
      .eq('tenant_id', req.tenant.id)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!current) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (current.status === status) {
      return res.status(200).json({
        data: current,
        unchanged: true
      });
    }

    const allowedNext = getAllowedNextStatuses(current.status, current.payment_method);
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        error: `Cannot transition order from '${current.status}' to '${status}'.`,
        code: 'INVALID_STATUS_TRANSITION'
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .eq('tenant_id', req.tenant.id)
      .select(ORDER_SELECT)
      .single();

    if (updateError) {
      return next(updateError);
    }

    (req.log || logger).info(
      { tenantId: req.tenant.id, orderId, from: current.status, to: status },
      'Order status updated'
    );

    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
