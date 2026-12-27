import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import {
  sha256,
  issueSessionTokens,
  rotateRefreshToken,
  revokeRefreshToken
} from '../lib/jwt.js';
import { logger } from '../lib/logger.js';
import { sendVerificationEmail } from '../lib/resend.js';
import { sendWhatsAppOtp } from '../lib/baileys.js';
import { authLimiter, sanitizeString } from '../middleware/security.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

router.use(authLimiter);

const BCRYPT_SALT_ROUNDS = 10;
const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PHONE_OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const GENERIC_RESEND_MESSAGE =
  'If an unverified merchant account exists for this email, a new verification link has been sent.';

const RESERVED_SUBDOMAINS = [
  'fallback',
  'api',
  'app',
  'www',
  'admin',
  'dashboard',
  'mail',
  'support',
  'billing',
  'status',
  'dev',
  'staging',
  'localhost'
];

const TENANT_PUBLIC_COLUMNS = [
  'id',
  'owner_id',
  'store_name',
  'subdomain',
  'custom_domain',
  'cf_status',
  'cf_verification_txt',
  'theme_color',
  'logo_url',
  'description',
  'subscription_status'
].join(', ');

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password cannot exceed 72 characters')
    .regex(/[a-zA-Z]/, 'Password must contain at least 1 letter')
    .regex(/[0-9]/, 'Password must contain at least 1 number'),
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
  storeName: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(3, 'Store name must be at least 3 characters')
        .max(80, 'Store name cannot exceed 80 characters')
    ),
  subdomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])?$/,
      'Subdomain must be 3-32 lowercase alphanumeric characters or hyphens'
    )
    .refine((val) => !RESERVED_SUBDOMAINS.includes(val), {
      message: 'This subdomain is reserved and cannot be used'
    })
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required')
});

const verifyEmailSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, 'Invalid verification code format')
});

const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address')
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

function resolveManagementOrigin(req) {
  return (process.env.MANAGEMENT_ORIGIN || req.headers.origin || 'http://localhost:5174').replace(
    /\/+$/,
    ''
  );
}

async function rollbackMerchant(merchantId, reqLog, requestId) {
  try {
    await supabase
      .from('verification_tokens')
      .delete()
      .eq('account_id', merchantId)
      .eq('account_role', 'merchant');
    await supabase.from('profile_merchant').delete().eq('id', merchantId);
  } catch (rollbackErr) {
    reqLog.error(
      { err: rollbackErr, merchantId, requestId },
      'CRITICAL: Merchant onboarding rollback failed'
    );
  }
}

/**
 * POST /api/auth/register
 * Atomically registers an unverified merchant in profile_merchant, creates an inactive tenant,
 * stores a hashed email verification token, and dispatches a Resend verification email.
 */
router.post('/register', async (req, res, next) => {
  try {
    const { email, password, fullName, storeName, subdomain } = registerSchema.parse(req.body);
    const reqLog = req.log || logger;

    // Pre-check database-managed reserved subdomains
    const { data: reservedSubdomain, error: reservedLookupError } = await supabase
      .from('reserved_subdomains')
      .select('id')
      .eq('subdomain', subdomain)
      .maybeSingle();

    if (reservedLookupError) {
      return next(reservedLookupError);
    }

    if (reservedSubdomain) {
      return res.status(400).json({
        error: 'This subdomain is reserved and cannot be registered.',
        code: 'SUBDOMAIN_RESERVED'
      });
    }

    // Pre-check subdomain availability
    const { data: existingTenant, error: tenantLookupError } = await supabase
      .from('tenants')
      .select('id')
      .eq('subdomain', subdomain)
      .maybeSingle();

    if (tenantLookupError) {
      return next(tenantLookupError);
    }

    if (existingTenant) {
      return res.status(409).json({ error: 'Subdomain is already taken' });
    }

    // Pre-check merchant email availability
    const { data: existingMerchant, error: emailLookupError } = await supabase
      .from('profile_merchant')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (emailLookupError) {
      return next(emailLookupError);
    }

    if (existingMerchant) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    // Step 1: Hash password and insert into profile_merchant
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const normalizedFullName = storeName;

    const { data: merchant, error: merchantInsertError } = await supabase
      .from('profile_merchant')
      .insert({
        email,
        password_hash: passwordHash,
        full_name: normalizedFullName,
        email_verified: false,
        phone_verified: false
      })
      .select('id, email')
      .single();

    if (merchantInsertError || !merchant?.id) {
      if (merchantInsertError?.code === '23505') {
        return res.status(409).json({ error: 'Email is already registered' });
      }
      return next(merchantInsertError || new Error('Failed to create merchant account'));
    }

    // Step 2: Insert inactive tenant record owned by the new merchant
    const { data: tenant, error: tenantInsertError } = await supabase
      .from('tenants')
      .insert({
        owner_id: merchant.id,
        store_name: storeName,
        subdomain,
        subscription_status: 'inactive'
      })
      .select('id')
      .single();

    if (tenantInsertError || !tenant) {
      reqLog.error(
        { err: tenantInsertError, merchantId: merchant.id, requestId: req.id },
        'Tenant creation failed during onboarding; rolling back merchant account'
      );
      await rollbackMerchant(merchant.id, reqLog, req.id);

      if (tenantInsertError?.code === '23505') {
        return res.status(409).json({ error: 'Subdomain is already taken' });
      }

      return res.status(500).json({ error: 'Failed to initialize storefront' });
    }

    // Step 3: Store hashed 24-hour email verification token
    const uniqCode = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(uniqCode);
    const expiresAt = new Date(Date.now() + EMAIL_TOKEN_TTL_MS).toISOString();

    const { error: tokenInsertError } = await supabase.from('verification_tokens').insert({
      account_id: merchant.id,
      account_role: 'merchant',
      type: 'email',
      target: email,
      token_hash: tokenHash,
      expires_at: expiresAt
    });

    if (tokenInsertError) {
      reqLog.error(
        { err: tokenInsertError, merchantId: merchant.id, requestId: req.id },
        'Verification token creation failed during onboarding; rolling back merchant account'
      );
      await rollbackMerchant(merchant.id, reqLog, req.id);
      return res.status(500).json({ error: 'Failed to initialize email verification' });
    }

    // Step 4: Send verification email via Resend
    const verifyUrl = `${resolveManagementOrigin(req)}/verif/${uniqCode}`;
    try {
      await sendVerificationEmail({
        to: email,
        storeName,
        verifyUrl
      });
    } catch (emailErr) {
      reqLog.error(
        { err: emailErr, merchantId: merchant.id, requestId: req.id },
        'Verification email dispatch failed during onboarding; rolling back merchant account'
      );
      await rollbackMerchant(merchant.id, reqLog, req.id);
      return next(emailErr);
    }

    reqLog.info(
      { accountId: merchant.id, tenantId: tenant.id },
      'Merchant registered; verification email sent'
    );

    return res.status(201).json({
      requiresVerification: true,
      email,
      message:
        'Registration successful. Please check your email to verify your account before signing in.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 * Authenticates Admin (profile_admin) or Merchant (profile_merchant) via bcrypt + Custom JWT.
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    let role = null;
    let account = null;

    // Step 1: Check profile_admin first
    const { data: adminAccount, error: adminError } = await supabase
      .from('profile_admin')
      .select('id, email, password_hash, full_name')
      .eq('email', email)
      .maybeSingle();

    if (adminError) {
      return next(adminError);
    }

    if (adminAccount) {
      role = 'admin';
      account = adminAccount;
    } else {
      // Step 2: Fallback to profile_merchant
      const { data: merchantAccount, error: merchantError } = await supabase
        .from('profile_merchant')
        .select('id, email, password_hash, full_name, phone, email_verified, phone_verified')
        .eq('email', email)
        .maybeSingle();

      if (merchantError) {
        return next(merchantError);
      }

      if (merchantAccount) {
        role = 'merchant';
        account = merchantAccount;
      }
    }

    if (!account || !account.password_hash) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isPasswordValid = await bcrypt.compare(password, account.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (role === 'merchant' && !account.email_verified) {
      return res.status(403).json({
        error: 'Please verify your email address before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
        email: account.email
      });
    }

    const session = await issueSessionTokens({
      accountId: account.id,
      role,
      tenantId: null
    });

    let tenant = null;
    if (role === 'merchant') {
      const { data: merchantTenant, error: tenantError } = await supabase
        .from('tenants')
        .select(TENANT_PUBLIC_COLUMNS)
        .eq('owner_id', account.id)
        .maybeSingle();

      if (tenantError) {
        return next(tenantError);
      }
      tenant = merchantTenant || null;
    }

    return res.status(200).json({
      user: {
        id: account.id,
        email: account.email,
        fullName: account.full_name || null,
        role,
        tenantId: null,
        phone: role === 'merchant' ? account.phone || null : null,
        emailVerified: role === 'admin' ? true : Boolean(account.email_verified),
        phoneVerified: role === 'admin' ? true : Boolean(account.phone_verified)
      },
      tenant,
      session
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/verify-email
 * Validates a merchant verification link, marks profile_merchant verified,
 * and activates inactive storefront.
 */
router.post('/verify-email', async (req, res, next) => {
  try {
    const { code } = verifyEmailSchema.parse(req.body);
    const reqLog = req.log || logger;
    const tokenHash = sha256(code.toLowerCase());
    const nowIso = new Date().toISOString();

    const { data: tokenRow, error: lookupError } = await supabase
      .from('verification_tokens')
      .select('id, account_id')
      .eq('token_hash', tokenHash)
      .eq('account_role', 'merchant')
      .eq('type', 'email')
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .maybeSingle();

    if (lookupError) {
      return next(lookupError);
    }

    if (!tokenRow?.account_id) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired.' });
    }

    const { data: merchant, error: merchantLookupError } = await supabase
      .from('profile_merchant')
      .select('id')
      .eq('id', tokenRow.account_id)
      .maybeSingle();

    if (merchantLookupError) {
      return next(merchantLookupError);
    }

    if (!merchant) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired.' });
    }

    const { error: markUsedError } = await supabase
      .from('verification_tokens')
      .update({ used_at: nowIso })
      .eq('id', tokenRow.id);

    if (markUsedError) {
      return next(markUsedError);
    }

    const { error: merchantUpdateError } = await supabase
      .from('profile_merchant')
      .update({ email_verified: true })
      .eq('id', tokenRow.account_id);

    if (merchantUpdateError) {
      return next(merchantUpdateError);
    }

    // Activate merchant store strictly if currently 'inactive' (never override 'suspended')
    const { error: tenantActivateError } = await supabase
      .from('tenants')
      .update({ subscription_status: 'active' })
      .eq('owner_id', tokenRow.account_id)
      .eq('subscription_status', 'inactive');

    if (tenantActivateError) {
      return next(tenantActivateError);
    }

    reqLog.info(
      { accountId: tokenRow.account_id },
      'Merchant email verified and storefront activated'
    );

    return res.status(200).json({
      verified: true,
      message: 'Email verified successfully. You can now sign in to your merchant portal.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/resend-verification
 * Anti-enumeration endpoint to resend a merchant email verification link with 60s cooldown.
 */
router.post('/resend-verification', async (req, res, next) => {
  try {
    const { email } = resendVerificationSchema.parse(req.body);
    const reqLog = req.log || logger;

    const { data: latestToken, error: tokenLookupError } = await supabase
      .from('verification_tokens')
      .select('account_id, created_at')
      .eq('account_role', 'merchant')
      .eq('type', 'email')
      .eq('target', email)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (tokenLookupError) {
      return next(tokenLookupError);
    }

    if (!latestToken?.account_id) {
      return res.status(200).json({ message: GENERIC_RESEND_MESSAGE });
    }

    const { data: merchant, error: merchantError } = await supabase
      .from('profile_merchant')
      .select('email_verified')
      .eq('id', latestToken.account_id)
      .maybeSingle();

    if (merchantError) {
      return next(merchantError);
    }

    if (!merchant || merchant.email_verified) {
      return res.status(200).json({ message: GENERIC_RESEND_MESSAGE });
    }

    const elapsedMs = Date.now() - new Date(latestToken.created_at).getTime();
    if (elapsedMs < RESEND_COOLDOWN_MS) {
      return res.status(429).json({
        error: 'Please wait 60 seconds before requesting another verification email.'
      });
    }

    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('store_name')
      .eq('owner_id', latestToken.account_id)
      .maybeSingle();

    if (tenantError) {
      return next(tenantError);
    }

    const uniqCode = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(uniqCode);
    const expiresAt = new Date(Date.now() + EMAIL_TOKEN_TTL_MS).toISOString();

    const { error: insertError } = await supabase.from('verification_tokens').insert({
      account_id: latestToken.account_id,
      account_role: 'merchant',
      type: 'email',
      target: email,
      token_hash: tokenHash,
      expires_at: expiresAt
    });

    if (insertError) {
      return next(insertError);
    }

    const verifyUrl = `${resolveManagementOrigin(req)}/verif/${uniqCode}`;
    await sendVerificationEmail({
      to: email,
      storeName: tenant?.store_name || 'Merchant Portal',
      verifyUrl
    });

    reqLog.info({ accountId: latestToken.account_id }, 'Merchant verification email resent');

    return res.status(200).json({ message: GENERIC_RESEND_MESSAGE });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/send-phone-otp
 * Generates a 6-digit WhatsApp OTP for the authenticated merchant with a 60s cooldown.
 */
router.post(
  '/send-phone-otp',
  authenticate,
  requireRole('merchant'),
  async (req, res, next) => {
    try {
      const { phone } = sendPhoneOtpSchema.parse(req.body);
      const reqLog = req.log || logger;
      const normalizedPhone = normalizeIndonesianPhone(phone);

      if (!normalizedPhone) {
        return res.status(400).json({
          error: 'Invalid Indonesian mobile phone number (use 08xxx, +628xxx, or 628xxx).'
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
        if (elapsedMs < RESEND_COOLDOWN_MS) {
          return res.status(429).json({
            error: 'Please wait 60 seconds before requesting a new OTP.'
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

      await sendWhatsAppOtp(normalizedPhone, otpCode, tenant?.store_name || 'Merchant Portal');

      reqLog.info({ merchantId: req.user.id }, 'Merchant phone OTP sent');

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
 * POST /api/auth/verify-phone-otp
 * Verifies the merchant's 6-digit WhatsApp OTP using timing-safe hash comparison.
 */
router.post(
  '/verify-phone-otp',
  authenticate,
  requireRole('merchant'),
  async (req, res, next) => {
    try {
      const { otp } = verifyPhoneOtpSchema.parse(req.body);
      const reqLog = req.log || logger;
      const nowIso = new Date().toISOString();

      const { data: tokenRow, error: lookupError } = await supabase
        .from('verification_tokens')
        .select('id, account_id, target, token_hash, attempts')
        .eq('account_id', req.user.id)
        .eq('account_role', 'merchant')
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

      const isValid = timingSafeHexEqual(sha256(otp), tokenRow.token_hash);

      if (!isValid) {
        const { error: incError } = await supabase
          .from('verification_tokens')
          .update({ attempts: currentAttempts + 1 })
          .eq('id', tokenRow.id);

        if (incError) {
          return next(incError);
        }

        return res.status(400).json({ error: 'Invalid OTP code.' });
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
          phone: tokenRow.target,
          phone_verified: true
        })
        .eq('id', req.user.id);

      if (updateMerchantError) {
        return next(updateMerchantError);
      }

      reqLog.info({ merchantId: req.user.id }, 'Merchant phone verified');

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

/**
 * POST /api/auth/refresh
 * Rotates a valid admin/merchant refresh token for a fresh session pair.
 */
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const session = await rotateRefreshToken(refreshToken, ['admin', 'merchant']);

    return res.status(200).json({ session });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/logout
 * Revokes the provided refresh token if present.
 */
router.post('/logout', async (req, res, next) => {
  try {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken === 'string' && refreshToken.trim()) {
      await revokeRefreshToken(refreshToken.trim());
    }

    return res.status(200).json({ loggedOut: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the authenticated profile and owned tenant storefront (for merchants).
 */
router.get('/me', authenticate, async (req, res, next) => {
  try {
    let tenant = null;

    if (req.user.role === 'merchant') {
      const { data: merchantTenant, error } = await supabase
        .from('tenants')
        .select(TENANT_PUBLIC_COLUMNS)
        .eq('owner_id', req.user.id)
        .maybeSingle();

      if (error) {
        return next(error);
      }
      tenant = merchantTenant || null;
    }

    return res.status(200).json({
      user: req.user,
      tenant
    });
  } catch (err) {
    next(err);
  }
});

export default router;
