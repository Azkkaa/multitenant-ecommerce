import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { logger } from '../lib/logger.js';
import { sanitizeString } from '../middleware/security.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { verifyTenantOwner } from '../middleware/verifyTenantOwner.js';

const router = express.Router({ mergeParams: true });

const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'store-assets';
const MAX_UPLOAD_BYTES = 2097152; // 2 MB

const CONTENT_TYPE_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

const TENANT_SETTINGS_COLUMNS = [
  'id',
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

// Protect all merchant store settings routes with JWT auth, merchant RBAC, and anti-IDOR check
router.use(authenticate, requireRole('merchant'), verifyTenantOwner);

const rejectEmptyStringForNumber = (val) => (val === '' || val === null ? NaN : val);

const safeHttpsUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const cleaned = sanitizeString(val);
    return cleaned === '' ? null : cleaned;
  })
  .refine(
    (val) => {
      if (val === undefined || val === null) return true;
      if (val.length > 500) return false;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'logoUrl must be a valid HTTPS URL (max 500 characters)' }
  );

const updateSettingsSchema = z.object({
  storeName: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(3, 'Store name must be at least 3 characters')
        .max(80, 'Store name cannot exceed 80 characters')
    )
    .optional(),
  description: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const cleaned = sanitizeString(val);
      return cleaned === '' ? null : cleaned;
    })
    .refine((val) => val === undefined || val === null || val.length <= 500, {
      message: 'Description cannot exceed 500 characters'
    }),
  themeColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Theme color must be a valid 6-digit hex color (e.g. #854D0E)')
    .transform((val) => val.toUpperCase())
    .optional(),
  logoUrl: safeHttpsUrlSchema
});

const logoUploadUrlSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'], {
    errorMap: () => ({ message: 'Content type must be image/jpeg, image/png, or image/webp' })
  }),
  fileSize: z.preprocess(
    rejectEmptyStringForNumber,
    z.coerce
      .number({ invalid_type_error: 'File size must be an integer' })
      .int('File size must be an integer')
      .min(1, 'File size must be at least 1 byte')
      .max(MAX_UPLOAD_BYTES, 'File size cannot exceed 2 MB')
  )
});

/**
 * PATCH /api/tenants/:tenantId/settings
 * Updates store branding/profile fields strictly whitelisted against mass-assignment.
 */
router.patch('/', async (req, res, next) => {
  try {
    const validated = updateSettingsSchema.parse(req.body);
    const reqLog = req.log || logger;

    const dbUpdates = {};
    if (validated.storeName !== undefined) dbUpdates.store_name = validated.storeName;
    if (validated.description !== undefined) dbUpdates.description = validated.description;
    if (validated.themeColor !== undefined) dbUpdates.theme_color = validated.themeColor;
    if (validated.logoUrl !== undefined) dbUpdates.logo_url = validated.logoUrl;

    if (Object.keys(dbUpdates).length === 0) {
      return res.status(400).json({ error: 'No valid fields provided' });
    }

    const { data, error } = await supabase
      .from('tenants')
      .update(dbUpdates)
      .eq('id', req.tenant.id)
      .select(TENANT_SETTINGS_COLUMNS)
      .single();

    if (error) {
      return next(error);
    }

    reqLog.info(
      { tenantId: req.tenant.id, updatedFields: Object.keys(dbUpdates) },
      'Store settings updated'
    );

    return res.status(200).json({ tenant: data });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/tenants/:tenantId/settings/logo-upload-url
 * Issues a tenant-scoped Supabase Storage signed upload URL for a store logo image.
 */
router.post('/logo-upload-url', async (req, res, next) => {
  try {
    const { contentType } = logoUploadUrlSchema.parse(req.body);
    const reqLog = req.log || logger;

    const ext = CONTENT_TYPE_TO_EXT[contentType];
    const filePath = `tenants/${req.tenant.id}/logo/${crypto.randomUUID()}.${ext}`;

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUploadUrl(filePath);

    if (error) {
      return next(error);
    }

    const { data: publicUrlData } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(filePath);

    reqLog.info(
      { tenantId: req.tenant.id, filePath },
      'Store logo upload URL generated'
    );

    return res.status(200).json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: filePath,
      publicUrl: publicUrlData.publicUrl
    });
  } catch (err) {
    next(err);
  }
});

export default router;
