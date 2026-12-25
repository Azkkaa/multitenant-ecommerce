import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  RefreshCw,
  Search,
  X,
  Pencil,
  Trash2,
  Package,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import ProductFormModal from '../../components/ProductFormModal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';

const PAGE_LIMIT = 20;
const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' }
];

function ProductThumbnail({ imageUrl, name }) {
  const [broken, setBroken] = useState(false);

  if (!imageUrl || broken) {
    return (
      <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 flex items-center justify-center flex-shrink-0">
        <Package className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      onError={() => setBroken(true)}
      className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-slate-50 flex-shrink-0"
      loading="lazy"
    />
  );
}

function StockBadge({ stock }) {
  const count = Number(stock) || 0;

  if (count === 0) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        Out of stock (0)
      </span>
    );
  }

  if (count <= 5) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        Low ({count})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
      {count}
    </span>
  );
}

function StatusToggle({ isActive, disabled, onToggle, productName }) {
  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={isActive}
        aria-label={`Toggle ${productName} visibility`}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
          isActive ? 'bg-emerald-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${
            isActive ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
      <span
        className={`text-xs font-semibold ${
          isActive ? 'text-emerald-700' : 'text-slate-500'
        }`}
      >
        {isActive ? 'Active' : 'Inactive'}
      </span>
    </div>
  );
}

function DeleteProductModal({
  product,
  deleting,
  deactivating,
  conflictMessage,
  errorMessage,
  onClose,
  onConfirmDelete,
  onDeactivateInstead
}) {
  useEffect(() => {
    if (!product) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !deleting && !deactivating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, deleting, deactivating, onClose]);

  if (!product) return null;

  const busy = deleting || deactivating;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-product-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="delete-product-title" className="text-base font-bold text-slate-900">
              Delete Product
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-slate-900">{product.name}</strong>? This action cannot be undone.
            </p>
          </div>
        </div>

        {conflictMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>{conflictMessage}</span>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>

          {conflictMessage ? (
            <button
              type="button"
              onClick={onDeactivateInstead}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 transition-colors shadow-xs"
            >
              {deactivating ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Deactivating...</span>
                </>
              ) : (
                <span>Deactivate Instead</span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onConfirmDelete}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 transition-colors shadow-xs"
            >
              {deleting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete Product</span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Products() {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || null;

  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0
  });

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchHint, setSearchHint] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Create / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  // Per-row toggle loading tracker
  const [togglingIds, setTogglingIds] = useState(() => new Set());

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deleteConflict, setDeleteConflict] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Toast feedback state
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, tone = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Debounce search input (400ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      const cleaned = searchInput.trim().slice(0, 50);
      setDebouncedSearch(cleaned);
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchProducts = useCallback(
    async (isRefresh = false) => {
      if (!tenantId) {
        setLoading(false);
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(PAGE_LIMIT)
        });

        if (statusFilter) {
          params.set('status', statusFilter);
        }

        if (debouncedSearch && /^[a-zA-Z0-9\s-]{1,50}$/.test(debouncedSearch)) {
          params.set('search', debouncedSearch);
        }

        const res = await managementApi(
          `/api/tenants/${tenantId}/products?${params.toString()}`,
          { method: 'GET' }
        );

        setProducts(Array.isArray(res?.data) ? res.data : []);
        setPagination(
          res?.pagination || {
            page,
            limit: PAGE_LIMIT,
            total: 0,
            totalPages: 0
          }
        );
      } catch (err) {
        setError(err?.message || 'Failed to load products.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tenantId, page, statusFilter, debouncedSearch]
  );

  useEffect(() => {
    fetchProducts(false);
  }, [fetchProducts]);

  const handleSearchChange = (e) => {
    const raw = e.target.value;
    const sanitized = raw.replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 50);

    if (raw !== sanitized) {
      setSearchHint('Only letters, numbers, spaces, and hyphens are allowed (max 50 chars).');
    } else {
      setSearchHint('');
    }

    setSearchInput(sanitized);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSearchHint('');
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSearchHint('');
    setStatusFilter('');
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setFormModalOpen(true);
  };

  const handleFormSubmit = async (payload) => {
    if (editingProduct) {
      await managementApi(`/api/tenants/${tenantId}/products/${editingProduct.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      showToast(`Updated "${payload.name}"`);
    } else {
      await managementApi(`/api/tenants/${tenantId}/products`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast(`Created "${payload.name}"`);
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    await fetchProducts(true);
  };

  const handleToggleStatus = async (product) => {
    const nextActive = !product.is_active;

    setTogglingIds((prev) => {
      const next = new Set(prev);
      next.add(product.id);
      return next;
    });

    try {
      const res = await managementApi(`/api/tenants/${tenantId}/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive })
      });

      const updated = res?.data;
      if (updated) {
        setProducts((prev) =>
          prev.map((item) => (item.id === product.id ? updated : item))
        );
      }

      showToast(
        nextActive
          ? `"${product.name}" is now visible on your storefront`
          : `"${product.name}" has been deactivated`
      );
    } catch (err) {
      showToast(err?.message || 'Failed to update product status', 'error');
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(product.id);
        return next;
      });
    }
  };

  const openDeleteModal = (product) => {
    setDeleteTarget(product);
    setDeleteConflict('');
    setDeleteError('');
  };

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setDeleteConflict('');
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteConflict('');
    setDeleteError('');

    try {
      await managementApi(`/api/tenants/${tenantId}/products/${deleteTarget.id}`, {
        method: 'DELETE'
      });

      const deletedName = deleteTarget.name;
      const wasLastOnPage = products.length === 1 && page > 1;
      closeDeleteModal();
      showToast(`Deleted "${deletedName}"`);

      if (wasLastOnPage) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await fetchProducts(true);
      }
    } catch (err) {
      if (err?.status === 409 && err?.data?.code === 'PRODUCT_HAS_ORDERS') {
        setDeleteConflict(err.message);
      } else {
        setDeleteError(err?.message || 'Unable to delete product. Please try again.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleDeactivateInstead = async () => {
    if (!deleteTarget) return;
    setDeactivating(true);
    setDeleteError('');

    try {
      const res = await managementApi(`/api/tenants/${tenantId}/products/${deleteTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: false })
      });

      const updated = res?.data;
      if (updated) {
        setProducts((prev) =>
          prev.map((item) => (item.id === deleteTarget.id ? updated : item))
        );
      }

      const name = deleteTarget.name;
      closeDeleteModal();
      showToast(`Deactivated "${name}"`);
    } catch (err) {
      setDeleteError(err?.message || 'Failed to deactivate product.');
    } finally {
      setDeactivating(false);
    }
  };

  if (!tenant) {
    return (
      <DashboardLayout title="Products">
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-6 flex items-start gap-4 shadow-xs"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Storefront Not Linked</h2>
            <p className="mt-1 text-sm text-slate-700">
              Storefront data is not linked to this account yet. Please contact support.
            </p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const totalPages = Math.max(1, pagination.totalPages || 0);
  const hasActiveFilters = Boolean(debouncedSearch || statusFilter);

  const headerActions = (
    <>
      <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
        {pagination.total} {pagination.total === 1 ? 'product' : 'products'}
      </span>
      <button
        type="button"
        onClick={() => fetchProducts(true)}
        disabled={loading || refreshing}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        <span className="hidden sm:inline">Refresh</span>
      </button>
      <button
        type="button"
        onClick={openCreateModal}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add Product</span>
      </button>
    </>
  );

  return (
    <DashboardLayout title="Products" headerActions={headerActions}>
      {/* Filter Toolbar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Search Input */}
          <div className="flex-1 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={handleSearchChange}
                placeholder="Search products by name..."
                maxLength={50}
                className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {searchHint && (
              <p className="mt-1.5 text-[11px] text-amber-700">{searchHint}</p>
            )}
          </div>

          {/* Status Filter Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {STATUS_FILTERS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Content Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Unable to Load Products</h2>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <button
              type="button"
              onClick={() => fetchProducts(false)}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Package className="w-6 h-6" />
            </div>
            {hasActiveFilters ? (
              <>
                <h2 className="text-base font-bold text-slate-900">No Matching Products</h2>
                <p className="mt-1 text-xs text-slate-500">
                  No products match your current search or status filter.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
                >
                  <span>Reset Filters</span>
                </button>
              </>
            ) : (
              <>
                <h2 className="text-base font-bold text-slate-900">No Products Yet</h2>
                <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                  Start building your storefront catalog by adding your first product.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Product</th>
                    <th className="py-3.5 px-4">Price</th>
                    <th className="py-3.5 px-4">Stock</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {products.map((product) => {
                    const isToggling = togglingIds.has(product.id);
                    return (
                      <tr key={product.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumbnail imageUrl={product.image_url} name={product.name} />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate max-w-xs">
                                {product.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {product.category || 'General'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {formatIDR(product.price)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StockBadge stock={product.stock} />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusToggle
                            isActive={Boolean(product.is_active)}
                            disabled={isToggling}
                            onToggle={() => handleToggleStatus(product)}
                            productName={product.name}
                          />
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(product)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteModal(product)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-slate-200">
              {products.map((product) => {
                const isToggling = togglingIds.has(product.id);
                return (
                  <div key={product.id} className="p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <ProductThumbnail imageUrl={product.image_url} name={product.name} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 line-clamp-1">
                          {product.name}
                        </p>
                        <p className="text-xs text-slate-500">{product.category || 'General'}</p>
                        <p className="mt-1 text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatIDR(product.price)}
                        </p>
                      </div>
                      <StockBadge stock={product.stock} />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <StatusToggle
                        isActive={Boolean(product.is_active)}
                        disabled={isToggling}
                        onToggle={() => handleToggleStatus(product)}
                        productName={product.name}
                      />

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(product)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(product)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Total: <strong className="text-slate-900">{pagination.total}</strong> products &bull; Page{' '}
                <strong className="text-slate-900">{pagination.page}</strong> of{' '}
                <strong className="text-slate-900">{totalPages}</strong>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Create / Edit Product Modal */}
      <ProductFormModal
        isOpen={formModalOpen}
        tenantId={tenantId}
        product={editingProduct}
        onClose={() => setFormModalOpen(false)}
        onSubmit={handleFormSubmit}
      />

      {/* Delete Confirmation Modal */}
      <DeleteProductModal
        product={deleteTarget}
        deleting={deleting}
        deactivating={deactivating}
        conflictMessage={deleteConflict}
        errorMessage={deleteError}
        onClose={closeDeleteModal}
        onConfirmDelete={handleConfirmDelete}
        onDeactivateInstead={handleDeactivateInstead}
      />

      {/* Toast Notification */}
      {toast && (
        <aside
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold max-w-sm ${
            toast.tone === 'error'
              ? 'bg-rose-900 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white p-0.5"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </aside>
      )}
    </DashboardLayout>
  );
}
