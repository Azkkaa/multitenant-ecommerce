import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Truck,
  RefreshCw,
  Search,
  X,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  AlertCircle
} from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import ProductCard from '../components/ProductCard.jsx';
import { apiRequest } from '../lib/api.js';
import { normalizeProduct } from '../lib/tenant.js';

const PAGE_LIMIT = 12;

function CatalogGridSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 animate-pulse">
      {Array.from({ length: 8 }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-2xl border border-[var(--border-tint)] overflow-hidden shadow-xs"
        >
          <div className="aspect-[4/3] bg-slate-200/80" />
          <div className="p-5 space-y-3">
            <div className="h-4 w-3/4 bg-slate-200 rounded" />
            <div className="h-3 w-full bg-slate-100 rounded" />
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <div className="h-5 w-24 bg-slate-200 rounded" />
              <div className="h-9 w-24 bg-slate-200 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { tenant } = useTenant();
  const catalogRef = useRef(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [page, setPage] = useState(1);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(['All']);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false
  });
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState(null);

  // Debounce search input (350ms) and reset to page 1 on change
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCatalogProducts = useCallback(async () => {
    if (!tenant?.tenantId) return;

    setLoadingProducts(true);
    setProductsError(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT)
      });

      if (selectedCategory && selectedCategory !== 'All') {
        params.set('category', selectedCategory);
      }

      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }

      const result = await apiRequest(`/api/storefront/products?${params.toString()}`, {
        method: 'GET',
        skipAuth: true
      });

      const list = Array.isArray(result?.data) ? result.data.map(normalizeProduct) : [];
      setProducts(list);

      if (Array.isArray(result?.categories)) {
        setCategories(['All', ...result.categories]);
      }

      const meta = result?.pagination;
      setPagination({
        page: meta?.page ?? page,
        limit: meta?.limit ?? PAGE_LIMIT,
        total: meta?.total ?? list.length,
        totalPages: meta?.totalPages ?? 1,
        hasNext: Boolean(meta?.hasNext),
        hasPrev: Boolean(meta?.hasPrev)
      });
    } catch (err) {
      setProductsError(err?.message || 'Gagal memuat katalog produk.');
    } finally {
      setLoadingProducts(false);
    }
  }, [tenant?.tenantId, page, selectedCategory, debouncedSearch]);

  useEffect(() => {
    fetchCatalogProducts();
  }, [fetchCatalogProducts]);

  const handleCategoryChange = (category) => {
    setSelectedCategory(category);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedCategory('All');
    setPage(1);
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === page) return;
    setPage(nextPage);
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!tenant) return null;

  return (
    <div className="pb-20">
      {/* Warm Framed Hero Section (Authentic Indonesian UMKM Merchant Style) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div className="relative overflow-hidden rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-tint)] p-6 sm:p-10 md:p-12 shadow-xs">
          {/* Subtle dynamic glow matching tenant theme */}
          <div
            className="absolute -top-32 right-0 w-[500px] h-[300px] rounded-full blur-3xl opacity-20 pointer-events-none"
            style={{ backgroundColor: tenant.themeColor }}
          />

          <div className="relative max-w-3xl">
            {/* Official Online Store Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold mb-5 bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)] shadow-2xs">
              <Sparkles className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span>Official Online Store</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
              {tenant.storeName}
            </h1>

            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed font-normal">
              {tenant.tagline ||
                'Explore our hand-selected catalog of premium quality products, prepared exclusively for our community.'}
            </p>

            {/* Store Value Highlights */}
            <div className="mt-8 pt-6 border-t border-[var(--border-tint)] grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-white/80 border border-[var(--border-tint)] text-xs text-slate-700 font-medium shadow-2xs">
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-tint-strong)] flex items-center justify-center text-[var(--color-primary)] flex-shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <span>Express Regional Shipping</span>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-white/80 border border-[var(--border-tint)] text-xs text-slate-700 font-medium shadow-2xs">
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-tint-strong)] flex items-center justify-center text-[var(--color-primary)] flex-shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <span>100% Genuine Quality</span>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-white/80 border border-[var(--border-tint)] text-xs text-slate-700 font-medium shadow-2xs">
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-tint-strong)] flex items-center justify-center text-[var(--color-primary)] flex-shrink-0">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <span>Guaranteed Customer Satisfaction</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Catalog & Interactive Controls Section */}
      <section
        ref={catalogRef}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 scroll-mt-24"
      >
        {/* Header with Title and Product Counter */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Curated Catalog</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Discover official items from {tenant.storeName}
            </p>
          </div>
          {!loadingProducts && !productsError && (
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[var(--surface-tint)] text-slate-700 border border-[var(--border-tint)] w-fit">
              Showing {products.length} of {pagination.total} items
            </span>
          )}
        </div>

        {/* Search Bar & Category Filter Pills */}
        <div className="space-y-4 mb-8">
          {/* Search Input */}
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products by title or keywords..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] shadow-2xs transition-all"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5 pl-1 pr-2">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Category:</span>
            </span>

            {categories.map((category) => {
              const isSelected = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => handleCategoryChange(category)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap active:scale-95 ${
                    isSelected
                      ? 'text-white bg-[var(--color-primary)] shadow-xs'
                      : 'bg-white border border-[var(--border-tint)] text-slate-600 hover:bg-[var(--surface-tint)] hover:text-slate-900'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* Loading State */}
        {loadingProducts && <CatalogGridSkeleton />}

        {/* Error State */}
        {!loadingProducts && productsError && (
          <div className="bg-white rounded-2xl border border-rose-200 p-10 text-center max-w-md mx-auto my-8 shadow-xs">
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Gagal memuat produk</h3>
            <p className="mt-1 text-xs text-slate-500">{productsError}</p>
            <button
              type="button"
              onClick={fetchCatalogProducts}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {/* Responsive CSS Grid mapping */}
        {!loadingProducts && !productsError && products.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {/* Pagination Bar (only when totalPages > 1) */}
            {pagination.totalPages > 1 && (
              <nav
                aria-label="Catalog pagination"
                className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white rounded-2xl border border-[var(--border-tint)] px-5 py-4 shadow-2xs"
              >
                <p className="text-xs sm:text-sm text-slate-600">
                  Halaman <strong className="text-slate-900">{pagination.page}</strong> dari{' '}
                  <strong className="text-slate-900">{pagination.totalPages}</strong>{' '}
                  <span className="text-slate-400">({pagination.total} produk)</span>
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!pagination.hasPrev || loadingProducts}
                    onClick={() => handlePageChange(pagination.page - 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={!pagination.hasNext || loadingProducts}
                    onClick={() => handlePageChange(pagination.page + 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}

        {/* Empty Search & Filter State */}
        {!loadingProducts && !productsError && products.length === 0 && (
          <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-12 text-center max-w-md mx-auto my-8 shadow-xs">
            <div className="w-12 h-12 rounded-xl bg-[var(--surface-tint)] text-[var(--color-primary)] flex items-center justify-center mx-auto mb-3">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">No matching products found</h3>
            <p className="mt-1 text-xs text-slate-500">
              {debouncedSearch
                ? `No products found matching "${debouncedSearch}". Try searching with different keywords or clearing active filters.`
                : 'No active products are available for this filter yet.'}
            </p>
            {(debouncedSearch || selectedCategory !== 'All') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
              >
                Reset Filters
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
