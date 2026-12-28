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

    // Branch 1: Merchant Subscription Invoice (`SUB-*`)
    if (order_id.startsWith('SUB-')) {
      const { data: invoice, error: invoiceLookupError } = await supabase
        .from('subscription_invoices')
        .select('id, tenant_id, plan_id, invoice_code, billing_cycle, amount, status')
        .eq('invoice_code', order_id)
        .maybeSingle();

      if (invoiceLookupError) {
        return next(invoiceLookupError);
      }

      if (!invoice) {
        reqLog.warn(
          { invoiceCode: order_id, transactionId: transaction_id },
          'Midtrans webhook received for unknown subscription invoice'
        );
        return res.status(404).json({ error: 'Subscription invoice not found' });
      }

      // Idempotency Guard: never re-extend an already paid subscription invoice
      if (invoice.status === 'paid') {
        reqLog.info(
          {
            invoiceCode: order_id,
            tenantId: invoice.tenant_id,
            transactionStatus: transaction_status
          },
          'Midtrans subscription webhook skipped (idempotent)'
        );
        return res.status(200).json({ received: true, idempotent: true });
      }

      let nextInvoiceStatus = invoice.status;

      if (
        transaction_status === 'settlement' ||
        (transaction_status === 'capture' && fraud_status === 'accept')
      ) {
        const { data: tenant, error: tenantLookupError } = await supabase
          .from('tenants')
          .select('id, subscription_expires_at')
          .eq('id', invoice.tenant_id)
          .maybeSingle();

        if (tenantLookupError) {
          return next(tenantLookupError);
        }

        if (!tenant) {
          reqLog.warn(
            { invoiceCode: order_id, tenantId: invoice.tenant_id },
            'Midtrans subscription webhook tenant not found'
          );
          return res.status(404).json({ error: 'Tenant not found' });
        }

        const now = new Date();
        const currentExpiresAt = tenant.subscription_expires_at
          ? new Date(tenant.subscription_expires_at)
          : null;
        const baseDate =
          currentExpiresAt &&
          !Number.isNaN(currentExpiresAt.getTime()) &&
          currentExpiresAt > now
            ? currentExpiresAt
            : now;
        const durationDays = invoice.billing_cycle === 'yearly' ? 365 : 30;
        const periodEnd = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

        const { error: invoiceUpdateError } = await supabase
          .from('subscription_invoices')
          .update({
            status: 'paid',
            payment_gateway_ref: transaction_id,
            paid_at: now.toISOString(),
            period_start: baseDate.toISOString(),
            period_end: periodEnd.toISOString()
          })
          .eq('id', invoice.id);

        if (invoiceUpdateError) {
          return next(invoiceUpdateError);
        }

        const { error: tenantUpdateError } = await supabase
          .from('tenants')
          .update({
            subscription_status: 'active',
            plan_id: invoice.plan_id,
            subscription_expires_at: periodEnd.toISOString()
          })
          .eq('id', invoice.tenant_id);

        if (tenantUpdateError) {
          return next(tenantUpdateError);
        }

        nextInvoiceStatus = 'paid';
      } else if (transaction_status === 'expire') {
        const { error: expireError } = await supabase
          .from('subscription_invoices')
          .update({
            status: 'expired',
            payment_gateway_ref: transaction_id
          })
          .eq('id', invoice.id);

        if (expireError) {
          return next(expireError);
        }

        nextInvoiceStatus = 'expired';
      } else if (transaction_status === 'cancel' || transaction_status === 'deny') {
        const { error: failError } = await supabase
          .from('subscription_invoices')
          .update({
            status: 'failed',
            payment_gateway_ref: transaction_id
          })
          .eq('id', invoice.id);

        if (failError) {
          return next(failError);
        }

        nextInvoiceStatus = 'failed';
      }

      reqLog.info(
        {
          invoiceCode: order_id,
          tenantId: invoice.tenant_id,
          transactionStatus: transaction_status,
          nextStatus: nextInvoiceStatus
        },
        'Midtrans subscription webhook processed'
      );

      return res.status(200).json({ received: true });
    }

    // Branch 2: Customer Storefront Order (`ORD-*`)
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
