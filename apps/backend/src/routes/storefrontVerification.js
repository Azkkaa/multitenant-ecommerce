import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { sha256 } from '../lib/jwt.js';
import { logger } from '../lib/logger.js';
import { env } from '../config/env.js';
import { sendVerificationEmail } from '../lib/resend.js';
import { sendWhatsAppOtp } from '../lib/baileys.js';
import { authLimiter } from '../middleware/security.js';
import { tenantResolver } from '../middleware/tenantResolver.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

const COOLDOWN_MS = 60 * 1000;
const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PHONE_OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const verifyEmailSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, 'Invalid verification code format')
});

const sendPhoneOtpSchema = z.object({
  phone: z.string().trim().min(8, 'Phone number is too short').max(20, 'Phone number is too long')
});

const verifyPhoneOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code')
});

/**
 * Constant-time comparison of two hex SHA-256 digests.
 */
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
 * Normalize Indonesian mobile phone numbers (08xxx, +628xxx, 628xxx) into 628xxx.
 */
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

/**
 * Resolve storefront base URL for verification links.
 */
function resolveStorefrontOrigin(req) {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }

  const host = req.tenant?.custom_domain
    ? req.tenant.custom_domain
    : `${req.tenant?.subdomain}.${env.PRIMARY_SAAS_DOMAIN}`;

  return `https://${host}`;
}

/**
 * Check 60-second cooldown for a customer verification token type.
 */
async function isWithinCooldown(accountId, type) {
  const { data: latestToken, error } = await supabase
    .from('verification_tokens')
    .select('created_at')
    .eq('account_id', accountId)
    .eq('account_role', 'customer')
    .eq('type', type)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!latestToken?.created_at) {
    return false;
  }

  const elapsed = Date.now() - new Date(latestToken.created_at).getTime();
  return elapsed < COOLDOWN_MS;
}

/**
 * POST /api/storefront/auth/send-email-verification
 * Generates a 24-hour verification link and sends it via Resend.
 */
router.post(
  '/auth/send-email-verification',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  authLimiter,
  async (req, res, next) => {
    try {
      if (req.user.emailVerified) {
        return res.status(400).json({ error: 'Email is already verified' });
      }

      if (await isWithinCooldown(req.user.id, 'email')) {
        return res.status(429).json({
          error: 'Please wait 60 seconds before requesting another verification email'
        });
      }

      const uniqCode = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256(uniqCode);
      const expiresAt = new Date(Date.now() + EMAIL_TOKEN_TTL_MS).toISOString();

      const { error: insertError } = await supabase.from('verification_tokens').insert({
        account_id: req.user.id,
        account_role: 'customer',
        type: 'email',
        target: req.user.email,
        token_hash: tokenHash,
        expires_at: expiresAt
      });

      if (insertError) {
        return next(insertError);
      }

      const baseUrl = resolveStorefrontOrigin(req);
      const verifyUrl = `${baseUrl}/verif/${uniqCode}`;

      await sendVerificationEmail({
        to: req.user.email,
        storeName: req.tenant.store_name,
        verifyUrl
      });

      (req.log || logger).info(
        { accountId: req.user.id, tenantId: req.tenant.id },
        'Customer email verification link sent'
      );

      return res.status(200).json({
        message: 'Verification link sent to your email.'
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/storefront/auth/verify-email
 * Validates a 64-char hex verification code and marks the customer's email verified in profile_user.
 */
router.post('/auth/verify-email', tenantResolver, authLimiter, async (req, res, next) => {
  try {
    const { code } = verifyEmailSchema.parse(req.body);
    const tokenHash = sha256(code.toLowerCase());
    const nowIso = new Date().toISOString();

    const { data: tokenRow, error: lookupError } = await supabase
      .from('verification_tokens')
      .select('id, account_id')
      .eq('token_hash', tokenHash)
      .eq('account_role', 'customer')
      .eq('type', 'email')
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!tokenRow?.account_id) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired' });
    }

    const { data: customer, error: customerLookupError } = await supabase
      .from('profile_user')
      .select('id')
      .eq('id', tokenRow.account_id)
      .eq('tenant_id', req.tenant.id)
      .maybeSingle();

    if (customerLookupError) {
      return next(customerLookupError);
    }

    if (!customer) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired' });
    }

    const { error: markUsedError } = await supabase
      .from('verification_tokens')
      .update({ used_at: nowIso })
      .eq('id', tokenRow.id);

    if (markUsedError) {
      return next(markUsedError);
    }

    const { error: profileUpdateError } = await supabase
      .from('profile_user')
      .update({ email_verified: true })
      .eq('id', tokenRow.account_id)
      .eq('tenant_id', req.tenant.id);

    if (profileUpdateError) {
      return next(profileUpdateError);
    }

    (req.log || logger).info(
      { accountId: tokenRow.account_id, tenantId: req.tenant.id },
      'Customer email verified'
    );

    return res.status(200).json({
      verified: true,
      message: 'Email verified successfully.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/storefront/auth/send-phone-otp
 * Generates a 6-digit OTP and dispatches it via WhatsApp (Baileys).
 */
router.post(
  '/auth/send-phone-otp',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  authLimiter,
  async (req, res, next) => {
    try {
      const { phone } = sendPhoneOtpSchema.parse(req.body);
      const normalizedPhone = normalizeIndonesianPhone(phone);

      if (!normalizedPhone) {
        return res.status(400).json({
          error: 'Invalid Indonesian mobile phone number (use 08xxx, +628xxx, or 628xxx)'
        });
      }

      if (await isWithinCooldown(req.user.id, 'phone')) {
        return res.status(429).json({
          error: 'Please wait 60 seconds before requesting a new OTP'
        });
      }

      const otpCode = crypto.randomInt(100000, 1000000).toString();
      const tokenHash = sha256(otpCode);
      const expiresAt = new Date(Date.now() + PHONE_OTP_TTL_MS).toISOString();

      const { error: insertError } = await supabase.from('verification_tokens').insert({
        account_id: req.user.id,
        account_role: 'customer',
        type: 'phone',
        target: normalizedPhone,
        token_hash: tokenHash,
        attempts: 0,
        expires_at: expiresAt
      });

      if (insertError) {
        return next(insertError);
      }

      await sendWhatsAppOtp(normalizedPhone, otpCode, req.tenant.store_name);

      (req.log || logger).info(
        { accountId: req.user.id, tenantId: req.tenant.id },
        'Customer WhatsApp OTP sent'
      );

      return res.status(200).json({
        message: 'Verification code sent to your WhatsApp.',
        phone: normalizedPhone
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/storefront/auth/verify-phone-otp
 * Verifies a 6-digit WhatsApp OTP using timing-safe hash comparison with attempt limits.
 */
router.post(
  '/auth/verify-phone-otp',
  tenantResolver,
  authenticate,
  requireRole('customer'),
  authLimiter,
  async (req, res, next) => {
    try {
      const { otp } = verifyPhoneOtpSchema.parse(req.body);
      const nowIso = new Date().toISOString();

      const { data: tokenRow, error: lookupError } = await supabase
        .from('verification_tokens')
        .select('id, account_id, target, token_hash, attempts')
        .eq('account_id', req.user.id)
        .eq('account_role', 'customer')
        .eq('type', 'phone')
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
          error: 'OTP expired or not found. Please request a new code.'
        });
      }

      const currentAttempts = Number(tokenRow.attempts) || 0;
      if (currentAttempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({
          error: 'Too many incorrect attempts. Please request a new OTP.'
        });
      }

      const providedHash = sha256(otp);
      const isValid = timingSafeHexEqual(providedHash, tokenRow.token_hash);

      if (!isValid) {
        const { error: incError } = await supabase
          .from('verification_tokens')
          .update({ attempts: currentAttempts + 1 })
          .eq('id', tokenRow.id);

        if (incError) {
          return next(incError);
        }

        return res.status(400).json({ error: 'Invalid OTP code' });
      }

      const { error: markUsedError } = await supabase
        .from('verification_tokens')
        .update({ used_at: nowIso })
        .eq('id', tokenRow.id);

      if (markUsedError) {
        return next(markUsedError);
      }

      const { error: profileUpdateError } = await supabase
        .from('profile_user')
        .update({
          phone: tokenRow.target,
          phone_verified: true
        })
        .eq('id', req.user.id)
        .eq('tenant_id', req.tenant.id);

      if (profileUpdateError) {
        return next(profileUpdateError);
      }

      (req.log || logger).info(
        { accountId: req.user.id, tenantId: req.tenant.id },
        'Customer phone number verified via WhatsApp OTP'
      );

      return res.status(200).json({
        verified: true,
        phone: tokenRow.target,
        message: 'Phone number verified successfully.'
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
