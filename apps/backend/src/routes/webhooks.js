import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { verifyMidtransSignature } from '../lib/midtrans.js';
import { logger } from '../lib/logger.js';

const router = Router();

const midtransWebhookSchema = z.object({
  order_id: z.string().min(1, 'order_id is required'),
  status_code: z.union([z.string().min(1), z.number()]).transform((v) => String(v)),
  gross_amount: z.union([z.string().min(1), z.number()]).transform((v) => String(v)),
  signature_key: z.string().min(1, 'signature_key is required'),
  transaction_status: z.string().min(1, 'transaction_status is required'),
  transaction_id: z.string().min(1, 'transaction_id is required'),
  fraud_status: z.string().optional()
});

/**
 * POST /api/webhooks/midtrans
 * Zero-Trust Midtrans payment notification handler.
 * Verifies SHA-512 signature before mutating order payment state.
 */
router.post('/midtrans', async (req, res, next) => {
  try {
    const reqLog = req.log || logger;
    const payload = midtransWebhookSchema.parse(req.body);
    const {
      order_id,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      transaction_id,
      fraud_status
    } = payload;

    const isValidSignature = verifyMidtransSignature({
      orderId: order_id,
      statusCode: status_code,
      grossAmount: gross_amount,
      signatureKey: signature_key
    });

    if (!isValidSignature) {
      reqLog.warn(
        { orderCode: order_id, transactionStatus: transaction_status, ip: req.ip },
        'Rejected Midtrans webhook with invalid signature'
      );
      return res.status(403).json({ error: 'Invalid signature' });
    }

    const { data: order, error: lookupError } = await supabase
      .from('orders')
      .select('id, order_code, status, payment_status')
      .eq('order_code', order_id)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!order) {
      reqLog.warn(
        { orderCode: order_id, transactionId: transaction_id },
        'Midtrans webhook received for unknown order'
      );
      return res.status(404).json({ error: 'Order not found' });
    }

    // Idempotency Guard: never regress an already paid or completed order
    if (order.status === 'paid' || order.status === 'completed') {
      reqLog.info(
        {
          orderCode: order_id,
          currentStatus: order.status,
          transactionStatus: transaction_status
        },
        'Midtrans webhook skipped (idempotent)'
      );
      return res.status(200).json({ received: true, idempotent: true });
    }

    let updatePayload = null;
    let nextStatus = order.status;

    if (
      transaction_status === 'settlement' ||
      (transaction_status === 'capture' && fraud_status === 'accept')
    ) {
      updatePayload = {
        status: 'paid',
        payment_status: 'paid',
        payment_gateway_ref: transaction_id,
        paid_at: new Date().toISOString()
      };
      nextStatus = 'paid';
    } else if (transaction_status === 'pending') {
      updatePayload = {
        payment_status: 'pending',
        payment_gateway_ref: transaction_id
      };
    } else if (transaction_status === 'expire') {
      updatePayload = {
        status: 'cancelled',
        payment_status: 'expired',
        payment_gateway_ref: transaction_id
      };
      nextStatus = 'cancelled';
    } else if (transaction_status === 'cancel' || transaction_status === 'deny') {
      updatePayload = {
        status: 'cancelled',
        payment_status: 'failed',
        payment_gateway_ref: transaction_id
      };
      nextStatus = 'cancelled';
    }

    if (updatePayload) {
      const { error: updateError } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', order.id);

      if (updateError) {
        return next(updateError);
      }
    }

    reqLog.info(
      {
        orderCode: order_id,
        transactionStatus: transaction_status,
        nextStatus
      },
      'Midtrans webhook processed'
    );

    return res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});

export default router;
