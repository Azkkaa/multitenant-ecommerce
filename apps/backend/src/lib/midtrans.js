import crypto from 'crypto';
import { env } from '../config/env.js';

const SANDBOX_SNAP_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const PRODUCTION_SNAP_URL = 'https://app.midtrans.com/snap/v1/transactions';

const ENABLED_PAYMENTS_MAP = {
  QRIS: ['other_qris'],
  EWALLET: ['gopay', 'shopeepay'],
  BANK_TRANSFER: ['bca_va', 'bni_va', 'bri_va', 'permata_va', 'echannel'],
  ALL: ['other_qris', 'gopay', 'shopeepay', 'bca_va', 'bni_va', 'bri_va', 'permata_va', 'echannel']
};

function getServerKey() {
  return (env.MIDTRANS_SERVER_KEY || process.env.MIDTRANS_SERVER_KEY || '').trim();
}

function getSignatureSecretKey() {
  return (
    env.MIDTRANS_SIGNATURE_SECRET_KEY || process.env.MIDTRANS_SIGNATURE_SECRET_KEY || getServerKey()
  ).trim();
}

function getSnapBaseUrl() {
  const isProd = (env.MIDTRANS_IS_PRODUCTION || process.env.MIDTRANS_IS_PRODUCTION) === 'true';
  return isProd ? PRODUCTION_SNAP_URL : SANDBOX_SNAP_URL;
}

/**
 * Returns true if the Midtrans server key is configured.
 */
export function isMidtransConfigured() {
  return Boolean(getServerKey());
}

/**
 * Returns the configured Midtrans client key (if set).
 */
export function getMidtransClientKey() {
  return (env.MIDTRANS_CLIENT_KEY || process.env.MIDTRANS_CLIENT_KEY || '').trim() || null;
}

/**
 * Creates a Midtrans Snap transaction for QRIS, EWALLET, BANK_TRANSFER, or ALL supported methods.
 *
 * @param {{
 *   orderCode: string,
 *   grossAmount: number,
 *   customerName: string,
 *   customerPhone: string,
 *   customerEmail?: string,
 *   paymentMethod?: 'QRIS' | 'EWALLET' | 'BANK_TRANSFER' | 'ALL'
 * }} params
 * @returns {Promise<{ snapToken: string, snapRedirectUrl: string }>}
 */
export async function createSnapTransaction({
  orderCode,
  grossAmount,
  customerName,
  customerPhone,
  customerEmail,
  paymentMethod = 'ALL'
}) {
  const serverKey = getServerKey();
  if (!serverKey) {
    throw new Error('Midtrans payment gateway is not configured (missing MIDTRANS_SERVER_KEY)');
  }

  const resolvedMethod = paymentMethod || 'ALL';
  const enabledPayments = ENABLED_PAYMENTS_MAP[resolvedMethod];
  if (!enabledPayments) {
    throw new Error(`Unsupported Midtrans payment method: ${resolvedMethod}`);
  }

  const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
  const payload = {
    transaction_details: {
      order_id: orderCode,
      gross_amount: grossAmount
    },
    customer_details: {
      first_name: customerName,
      phone: customerPhone,
      email: customerEmail || undefined
    },
    enabled_payments: enabledPayments
  };

  const response = await fetch(getSnapBaseUrl(), {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000)
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data?.token) {
    const errorDetail =
      (Array.isArray(data?.error_messages) && data.error_messages.join('; ')) ||
      data?.status_message ||
      response.statusText ||
      'Unknown Midtrans error';
    throw new Error(`Midtrans Snap API error (HTTP ${response.status}): ${errorDetail}`);
  }

  return {
    snapToken: data.token,
    snapRedirectUrl: data.redirect_url
  };
}

/**
 * Verifies the SHA-512 webhook signature sent by Midtrans using constant-time comparison.
 *
 * @param {{
 *   orderId: string,
 *   statusCode: string,
 *   grossAmount: string,
 *   signatureKey: string
 * }} params
 * @returns {boolean}
 */
export function verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey }) {
  const signatureSecret = getSignatureSecretKey();
  if (
    !signatureSecret ||
    !orderId ||
    !statusCode ||
    grossAmount === undefined ||
    grossAmount === null ||
    !signatureKey
  ) {
    return false;
  }

  const expected = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${signatureSecret}`)
    .digest('hex');

  const provided = String(signatureKey).trim().toLowerCase();

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
