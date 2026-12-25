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

// Protect all merchant product routes with JWT auth, merchant RBAC, and anti-IDOR check
router.use(authenticate, requireRole('merchant'), verifyTenantOwner);

const PRODUCT_COLUMNS = [
  'id',
  'name',
  'description',
  'price',
  'category',
  'image_url',
  'rating',
  'reviews_count',
  'stock',
  'is_active',
  'created_at'
].join(', ');

const uuidSchema = z.string().uuid('Invalid product ID format');

const rejectEmptyStringForNumber = (val) => (val === '' || val === null ? NaN : val);

const safeImageUrlSchema = z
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
    { message: 'imageUrl must be a valid HTTPS URL (max 500 characters)' }
  );

const descriptionSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const cleaned = sanitizeString(val);
    return cleaned === '' ? null : cleaned;
  })
  .refine((val) => val === undefined || val === null || val.length <= 2000, {
    message: 'Description cannot exceed 2000 characters'
  });

const uploadUrlSchema = z.object({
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

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['active', 'inactive']).optional(),
  search: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\s-]{1,50}$/, 'Invalid search query format')
    .optional(),
  category: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\s&-]{1,60}$/, 'Invalid category filter format')
    .optional()
});

const createProductSchema = z.object({
  name: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(2, 'Product name must be at least 2 characters')
        .max(150, 'Product name cannot exceed 150 characters')
    ),
  description: descriptionSchema,
  price: z.preprocess(
    rejectEmptyStringForNumber,
    z.coerce
      .number({ invalid_type_error: 'Price must be an integer' })
      .int('Price must be an integer')
      .min(0, 'Price cannot be negative')
      .max(1000000000, 'Price exceeds maximum allowed value')
  ),
  category: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(2, 'Category must be at least 2 characters')
        .max(60, 'Category cannot exceed 60 characters')
    )
    .optional()
    .default('General'),
  stock: z
    .preprocess(
      (val) => (val === undefined ? 0 : rejectEmptyStringForNumber(val)),
      z.coerce
        .number({ invalid_type_error: 'Stock must be an integer' })
        .int('Stock must be an integer')
        .min(0, 'Stock cannot be negative')
        .max(100000, 'Stock exceeds maximum allowed value')
    )
    .default(0),
  imageUrl: safeImageUrlSchema,
  isActive: z.boolean().optional().default(true)
});

const updateProductSchema = z.object({
  name: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(2, 'Product name must be at least 2 characters')
        .max(150, 'Product name cannot exceed 150 characters')
    )
    .optional(),
  description: descriptionSchema,
  price: z
    .preprocess(
      (val) => (val === undefined ? undefined : rejectEmptyStringForNumber(val)),
      z.coerce
        .number({ invalid_type_error: 'Price must be an integer' })
        .int('Price must be an integer')
        .min(0, 'Price cannot be negative')
        .max(1000000000, 'Price exceeds maximum allowed value')
    )
    .optional(),
  category: z
    .string()
    .transform((val) => sanitizeString(val))
    .pipe(
      z
        .string()
        .min(2, 'Category must be at least 2 characters')
        .max(60, 'Category cannot exceed 60 characters')
    )
    .optional(),
  stock: z
    .preprocess(
      (val) => (val === undefined ? undefined : rejectEmptyStringForNumber(val)),
      z.coerce
        .number({ invalid_type_error: 'Stock must be an integer' })
        .int('Stock must be an integer')
        .min(0, 'Stock cannot be negative')
        .max(100000, 'Stock exceeds maximum allowed value')
    )
    .optional(),
  imageUrl: safeImageUrlSchema,
  isActive: z.boolean().optional()
});

/**
 * GET /api/tenants/:tenantId/products
 * Lists paginated products strictly scoped to the authenticated merchant's tenant.
 */
router.get('/', async (req, res, next) => {
  try {
    const { page, limit, status, search, category } = listQuerySchema.parse(req.query);

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('products')
      .select(PRODUCT_COLUMNS, { count: 'exact' })
      .eq('tenant_id', req.tenant.id);

    if (status === 'active') {
      query = query.eq('is_active', true);
    } else if (status === 'inactive') {
      query = query.eq('is_active', false);
    }

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    if (category) {
      query = query.eq('category', category);
    }

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return next(error);
    }

    const total = count ?? 0;
    const totalPages = Math.ceil(total / limit);

    return res.json({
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
 * POST /api/tenants/:tenantId/products/upload-url
 * Issues a tenant-scoped Supabase Storage signed upload URL for a product image.
 * Registered before /:productId routes so "upload-url" is not matched as a product UUID.
 */
router.post('/upload-url', async (req, res, next) => {
  try {
    const { contentType } = uploadUrlSchema.parse(req.body);
    const reqLog = req.log || logger;

    const ext = CONTENT_TYPE_TO_EXT[contentType];
    const filePath = `tenants/${req.tenant.id}/products/${crypto.randomUUID()}.${ext}`;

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
      'Product image upload URL generated'
    );

    return res.status(200).json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: data.path || filePath,
      publicUrl: publicUrlData.publicUrl
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/tenants/:tenantId/products/:productId
 * Fetches a single product scoped to req.tenant.id.
 */
router.get('/:productId', async (req, res, next) => {
  try {
    const productId = uuidSchema.parse(req.params.productId);

    const { data, error } = await supabase
      .from('products')
      .select(PRODUCT_COLUMNS)
      .eq('id', productId)
      .eq('tenant_id', req.tenant.id)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!data) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/tenants/:tenantId/products
 * Creates a new product under req.tenant.id with strict anti mass-assignment whitelist.
 */
router.post('/', async (req, res, next) => {
  try {
    const validated = createProductSchema.parse(req.body);
    const reqLog = req.log || logger;

    const insertPayload = {
      tenant_id: req.tenant.id,
      name: validated.name,
      description: validated.description ?? null,
      price: validated.price,
      category: validated.category,
      stock: validated.stock,
      image_url: validated.imageUrl ?? null,
      is_active: validated.isActive
    };

    const { data, error } = await supabase
      .from('products')
      .insert(insertPayload)
      .select(PRODUCT_COLUMNS)
      .single();

    if (error) {
      return next(error);
    }

    reqLog.info(
      { tenantId: req.tenant.id, productId: data.id },
      'Product created'
    );

    return res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/tenants/:tenantId/products/:productId
 * Updates allowed fields on an existing product scoped to req.tenant.id.
 */
router.patch('/:productId', async (req, res, next) => {
  try {
    const productId = uuidSchema.parse(req.params.productId);
    const validated = updateProductSchema.parse(req.body);

    const updates = {};
    if (validated.name !== undefined) updates.name = validated.name;
    if (validated.description !== undefined) updates.description = validated.description;
    if (validated.price !== undefined) updates.price = validated.price;
    if (validated.category !== undefined) updates.category = validated.category;
    if (validated.stock !== undefined) updates.stock = validated.stock;
    if (validated.imageUrl !== undefined) updates.image_url = validated.imageUrl;
    if (validated.isActive !== undefined) updates.is_active = validated.isActive;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields provided' });
    }

    const { data, error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', productId)
      .eq('tenant_id', req.tenant.id)
      .select(PRODUCT_COLUMNS)
      .maybeSingle();

    if (error) {
      return next(error);
    }

    if (!data) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/tenants/:tenantId/products/:productId
 * Deletes a product if no orders reference it; returns 409 PRODUCT_HAS_ORDERS on FK conflict.
 */
router.delete('/:productId', async (req, res, next) => {
  try {
    const productId = uuidSchema.parse(req.params.productId);
    const reqLog = req.log || logger;

    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('tenant_id', req.tenant.id)
      .select('id')
      .maybeSingle();

    if (error) {
      if (error.code === '23503') {
        return res.status(409).json({
          error: 'Product cannot be deleted because it has existing orders. Deactivate it instead.',
          code: 'PRODUCT_HAS_ORDERS'
        });
      }
      return next(error);
    }

    if (!data) {
      return res.status(404).json({ error: 'Product not found' });
    }

    reqLog.info(
      { tenantId: req.tenant.id, productId: data.id },
      'Product deleted'
    );

    return res.json({ deleted: true, id: data.id });
  } catch (err) {
    next(err);
  }
});

export default router;
