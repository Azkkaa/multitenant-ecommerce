import { apiRequest } from './api.js';

/**
 * Fetch and normalize storefront configuration & active products from backend API.
 *
 * @returns {Promise<object>} Normalized tenant store object or not-found marker
 */
export async function fetchTenantConfig() {
  try {
    const data = await apiRequest('/api/storefront/config', {
      method: 'GET'
    });

    const store = data?.store || {};
    const products = Array.isArray(data?.products) ? data.products : [];

    return {
      isNotFound: false,
      tenantId: store.id,
      storeName: store.store_name || store.storeName || '',
      tagline: store.description || '',
      themeColor: store.theme_color || store.themeColor || '#78350F',
      logoUrl: store.logo_url || store.logoUrl || '',
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        price: Number(p.price) || 0,
        currency: 'IDR',
        category: p.category || 'General',
        rating: Number(p.rating) || 5.0,
        reviewCount: p.reviews_count || 0,
        imageUrl: p.image_url || '',
        description: p.description || '',
        features: Array.isArray(p.features) ? p.features : [],
        inStock: typeof p.stock === 'number' ? p.stock > 0 : true,
        stock: p.stock ?? 0
      }))
    };
  } catch (err) {
    if (err?.status === 404) {
      return {
        isNotFound: true,
        message: 'Storefront not found or inactive.'
      };
    }
    throw err;
  }
}
