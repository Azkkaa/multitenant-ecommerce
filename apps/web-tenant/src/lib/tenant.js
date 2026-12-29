import { apiRequest } from './api.js';

/**
 * Normalizes a backend product record (snake_case) into the storefront UI shape.
 *
 * @param {object} p
 * @returns {object}
 */
export function normalizeProduct(p) {
  const stock = typeof p?.stock === 'number' ? p.stock : Number(p?.stock ?? 0);
  const safeStock = Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0;

  return {
    id: p.id,
    name: p.name,
    price: Number(p.price) || 0,
    currency: 'IDR',
    category: p.category || 'General',
    rating: Number(p.rating) || 0,
    reviewCount: Number(p.reviews_count) || 0,
    imageUrl: p.image_url || '',
    description: p.description || '',
    features: Array.isArray(p.features) ? p.features : [],
    stock: safeStock,
    inStock: safeStock > 0
  };
}

/**
 * Fetch and normalize storefront configuration & active products from backend API.
 * Captures structured tenant availability codes (TENANT_NOT_FOUND, TENANT_INACTIVE, TENANT_SUSPENDED).
 *
 * @returns {Promise<object>} Normalized tenant store object or unavailable status object
 */
export async function fetchTenantConfig() {
  try {
    const data = await apiRequest('/api/storefront/config', {
      method: 'GET'
    });

    const store = data?.store || {};
    const rawContact = data?.contact || store?.contact || {};
    const products = Array.isArray(data?.products) ? data.products : [];

    return {
      isUnavailable: false,
      isNotFound: false,
      tenantId: store.id,
      storeName: store.store_name || store.storeName || '',
      tagline: store.description || '',
      themeColor: store.theme_color || store.themeColor || '#78350F',
      logoUrl: store.logo_url || store.logoUrl || '',
      contact: {
        email:
          typeof rawContact.email === 'string' && rawContact.email.trim()
            ? rawContact.email.trim()
            : null,
        phone:
          typeof rawContact.phone === 'string' && rawContact.phone.trim()
            ? rawContact.phone.trim()
            : null
      },
      products: products.map(normalizeProduct)
    };
  } catch (err) {
    const code = err?.data?.code || null;
    const storeName = err?.data?.storeName || null;

    if (
      code === 'TENANT_SUSPENDED' ||
      code === 'TENANT_INACTIVE' ||
      code === 'TENANT_NOT_FOUND' ||
      err?.status === 404 ||
      err?.status === 403
    ) {
      const resolvedCode =
        code || (err?.status === 404 ? 'TENANT_NOT_FOUND' : 'TENANT_INACTIVE');
      return {
        isUnavailable: true,
        isNotFound: resolvedCode === 'TENANT_NOT_FOUND',
        errorCode: resolvedCode,
        storeName,
        message: err?.message || ''
      };
    }

    throw err;
  }
}
